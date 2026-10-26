// SPDX-License-Identifier: AGPL-3.0-or-later

use crate::{
    api::client::AdminApiClient,
    config::AdminConfig,
    middleware::csrf::CsrfToken,
    oauth2,
    session::{
        self, SESSION_COOKIE_NAME, SESSION_MAX_AGE, SessionAuthMethod, admin_cookie_path,
        append_cookies, clear_cookie_values,
    },
    state::AppState,
};
use axum::{
    Json, Router,
    extract::{Extension, Query, State},
    http::{HeaderMap, Method, StatusCode, header},
    response::{Html, IntoResponse, Redirect, Response},
    routing::{get, post},
};
use base64::{Engine as _, engine::general_purpose::URL_SAFE_NO_PAD};
use hmac::{Hmac, KeyInit, Mac};
use rand::RngExt;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::time::{SystemTime, UNIX_EPOCH};

type HmacSha256 = Hmac<Sha256>;

const OAUTH_STATE_MAX_AGE_SECONDS: u64 = 300;
const OAUTH_STATE_NONCE_BYTES: usize = 16;
const OAUTH_STATE_VERIFIER_HASH_BYTES: usize = 32;
const OAUTH_STATE_PAYLOAD_BYTES: usize =
    std::mem::size_of::<u64>() + OAUTH_STATE_NONCE_BYTES + OAUTH_STATE_VERIFIER_HASH_BYTES;
const OAUTH_FLOW_STORAGE_KEY: &str = "sidra-admin-oauth-flow";
const OAUTH_FINISH_HEADER: &str = "x-sidra-admin-oauth";

#[derive(Deserialize)]
struct CallbackQuery {
    code: Option<String>,
    state: Option<String>,
}

#[derive(Deserialize)]
struct CallbackFinishBody {
    code: String,
    state: String,
    verifier: String,
}

#[derive(Serialize)]
struct CallbackFinishResponse {
    redirect_to: String,
}

#[derive(Deserialize)]
struct PasswordLoginBody {
    identifier: String,
    password: String,
    captcha_token: Option<String>,
}

#[derive(Deserialize)]
struct TotpLoginBody {
    code: String,
}

#[derive(Deserialize)]
struct WebAuthnLoginBody {
    response: Value,
    challenge: String,
}

const PENDING_MFA_COOKIE_NAME: &str = "admin_login_mfa";
const PENDING_MFA_MAX_AGE: i64 = 300;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/login", get(login_page))
        .route("/auth/password/login", post(password_login))
        .route("/auth/password/mfa/totp", post(password_mfa_totp))
        .route(
            "/auth/password/mfa/webauthn/options",
            post(password_mfa_webauthn_options),
        )
        .route(
            "/auth/password/mfa/webauthn",
            post(password_mfa_webauthn),
        )
        .route("/auth/start", get(auth_start))
        .route(
            "/oauth2_callback",
            get(oauth2_callback_page).post(oauth2_callback_finish),
        )
        .route("/logout", post(logout))
}

async fn login_page(
    State(state): State<AppState>,
    headers: axum::http::HeaderMap,
    Extension(csrf): Extension<CsrfToken>,
) -> Response {
    let config = state.config();
    if let Some(session_value) = extract_cookie(&headers, SESSION_COOKIE_NAME)
        && session::parse_session(&session_value, &config.secret_key_base).is_some()
    {
        return Redirect::to(&format!("{}/", config.base_path.trim_end_matches('/'))).into_response();
    }
    crate::routes::ui::login_index_html(&state, &csrf)
}

async fn password_login(
    State(state): State<AppState>,
    Json(body): Json<PasswordLoginBody>,
) -> Response {
    let captcha_token = body.captcha_token.clone();
    let api_body = json!({"login": body.identifier, "password": body.password});
    let (status, response) = match public_api_post(
        &state,
        "/auth/login",
        &api_body,
        captcha_token.as_deref(),
    )
    .await
    {
        Ok(reply) => reply,
        Err(response) => return response,
    };
    if !status.is_success() {
        return api_error_response(status, &response);
    }

    if response.get("mfa").and_then(Value::as_bool) == Some(true) {
        let Some(ticket) = response.get("ticket").and_then(Value::as_str) else {
            return StatusCode::BAD_GATEWAY.into_response();
        };
        let config = state.config();
        let cookie = pending_mfa_cookie(
            config,
            &session::create_pending_mfa_ticket(ticket, &config.secret_key_base),
        );
        return json_response(
            StatusCode::OK,
            json!({
                "mfa_required": true,
                "totp": response.get("totp").and_then(Value::as_bool).unwrap_or(false),
                "webauthn": response.get("webauthn").and_then(Value::as_bool).unwrap_or(false),
                "backup_codes": response.get("backup_codes").and_then(Value::as_bool).unwrap_or(false),
            }),
            &[cookie],
        );
    }

    finish_password_login(&state, &response).await
}

async fn password_mfa_totp(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<TotpLoginBody>,
) -> Response {
    let Some(ticket) = pending_mfa_ticket(&state, &headers) else {
        return json_response(
            StatusCode::UNAUTHORIZED,
            json!({"message": "Your sign-in challenge expired. Sign in again."}),
            &clear_cookie_values(PENDING_MFA_COOKIE_NAME, state.config()),
        );
    };
    let api_body = json!({"ticket": ticket, "code": body.code});
    let (status, response) = match public_api_post(&state, "/auth/login/mfa/totp", &api_body, None).await {
        Ok(reply) => reply,
        Err(response) => return response,
    };
    if !status.is_success() {
        return api_error_response(status, &response);
    }
    finish_password_login(&state, &response).await
}

async fn password_mfa_webauthn_options(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Response {
    let Some(ticket) = pending_mfa_ticket(&state, &headers) else {
        return StatusCode::UNAUTHORIZED.into_response();
    };
    let api_body = json!({"ticket": ticket});
    let (status, response) = match public_api_post(
        &state,
        "/auth/login/mfa/webauthn/authentication-options",
        &api_body,
        None,
    )
    .await
    {
        Ok(reply) => reply,
        Err(response) => return response,
    };
    if !status.is_success() {
        return api_error_response(status, &response);
    }
    Json(response).into_response()
}

async fn password_mfa_webauthn(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<WebAuthnLoginBody>,
) -> Response {
    let Some(ticket) = pending_mfa_ticket(&state, &headers) else {
        return json_response(
            StatusCode::UNAUTHORIZED,
            json!({"message": "Your sign-in challenge expired. Sign in again."}),
            &clear_cookie_values(PENDING_MFA_COOKIE_NAME, state.config()),
        );
    };
    let api_body = json!({"ticket": ticket, "response": body.response, "challenge": body.challenge});
    let (status, response) = match public_api_post(
        &state,
        "/auth/login/mfa/webauthn",
        &api_body,
        None,
    )
    .await
    {
        Ok(reply) => reply,
        Err(response) => return response,
    };
    if !status.is_success() {
        return api_error_response(status, &response);
    }
    finish_password_login(&state, &response).await
}

async fn public_api_post(
    state: &AppState,
    path: &str,
    body: &Value,
    captcha_token: Option<&str>,
) -> Result<(StatusCode, Value), Response> {
    let client = AdminApiClient::anonymous(state.http_client(), state.config());
    let upstream = client
        .send_raw(
            Method::POST,
            path,
            body,
            captcha_token.map(|token| ("x-captcha-token", token)),
        )
        .await
        .map_err(|error| {
            tracing::warn!(%error, "admin sign-in API request failed");
            StatusCode::BAD_GATEWAY.into_response()
        })?;
    let status = upstream.status();
    let response = upstream.json::<Value>().await.unwrap_or(Value::Null);
    Ok((status, response))
}

fn api_error_response(status: StatusCode, response: &Value) -> Response {
    if matches!(
        response.get("code").and_then(Value::as_str),
        Some("CAPTCHA_REQUIRED" | "INVALID_CAPTCHA")
    ) && response.get("captcha_provider").and_then(Value::as_str) == Some("altcha")
        && response.get("altcha_challenge").is_some()
    {
        return json_response(
            StatusCode::BAD_REQUEST,
            json!({
                "code": response.get("code"),
                "captcha_provider": "altcha",
                "altcha_challenge": response.get("altcha_challenge"),
            }),
            &[],
        );
    }
    let (status, message) = match status {
        StatusCode::UNAUTHORIZED => (
            StatusCode::UNAUTHORIZED,
            "The username or email and password do not match.",
        ),
        StatusCode::FORBIDDEN => (
            StatusCode::FORBIDDEN,
            "Sign-in was blocked. Check your account or contact an administrator.",
        ),
        StatusCode::TOO_MANY_REQUESTS => (
            StatusCode::TOO_MANY_REQUESTS,
            "Too many sign-in attempts. Try again shortly.",
        ),
        _ => (
            StatusCode::BAD_REQUEST,
            "Unable to complete sign-in. Check the details and try again.",
        ),
    };
    json_response(status, json!({"message": message}), &[])
}

async fn finish_password_login(state: &AppState, response: &Value) -> Response {
    let (Some(user_id), Some(access_token)) = (
        response.get("user_id").and_then(Value::as_str),
        response.get("token").and_then(Value::as_str),
    ) else {
        return StatusCode::BAD_GATEWAY.into_response();
    };
    let config = state.config();
    let candidate = session::Session {
        user_id: user_id.to_owned(),
        access_token: access_token.to_owned(),
        created_at: now_seconds(),
        auth_method: SessionAuthMethod::Password,
    };
    let api_client = AdminApiClient::new(state.http_client(), config, &candidate);
    let authorized_admin = match api_client.get_current_admin().await {
        Ok(admin) if admin.id == user_id => true,
        Ok(admin) => {
            tracing::warn!(
                expected_user_id = %user_id,
                admin_user_id = %admin.id,
                "password sign-in returned a different admin identity"
            );
            false
        }
        Err(error) => {
            tracing::warn!(%error, "password sign-in could not verify admin access");
            false
        }
    };
    if !authorized_admin {
        if let Err(error) = api_client
            .send_void(Method::POST, "/auth/logout", None::<&Value>, None)
            .await
        {
            tracing::warn!(%error, "failed to revoke a non-admin password sign-in token");
        }
        return json_response(
            StatusCode::FORBIDDEN,
            json!({"message": "This account cannot access the admin console."}),
            &clear_cookie_values(PENDING_MFA_COOKIE_NAME, config),
        );
    }

    let cookie = session_cookie(
        config,
        &session::create_password_session(user_id, access_token, &config.secret_key_base),
    );
    let mut cookies = clear_cookie_values(SESSION_COOKIE_NAME, config);
    cookies.extend(clear_cookie_values(PENDING_MFA_COOKIE_NAME, config));
    cookies.push(cookie);
    json_response(
        StatusCode::OK,
        json!({"redirect_to": format!("{}/", config.base_path.trim_end_matches('/'))}),
        &cookies,
    )
}

fn pending_mfa_ticket(state: &AppState, headers: &HeaderMap) -> Option<String> {
    let config = state.config();
    let cookie = extract_cookie(headers, PENDING_MFA_COOKIE_NAME)?;
    session::parse_pending_mfa_ticket(&cookie, &config.secret_key_base)
}

fn pending_mfa_cookie(config: &AdminConfig, value: &str) -> String {
    let secure = if config.secure_cookies() { "; Secure" } else { "" };
    format!(
        "{PENDING_MFA_COOKIE_NAME}={value}; Path={}; HttpOnly; SameSite=Lax; Max-Age={PENDING_MFA_MAX_AGE}{secure}",
        admin_cookie_path(config)
    )
}

fn session_cookie(config: &AdminConfig, value: &str) -> String {
    let secure = if config.secure_cookies() { "; Secure" } else { "" };
    format!(
        "{}={value}; Path={}; HttpOnly; SameSite=Lax; Max-Age={SESSION_MAX_AGE}{secure}",
        SESSION_COOKIE_NAME,
        admin_cookie_path(config)
    )
}

fn json_response(status: StatusCode, body: Value, cookies: &[String]) -> Response {
    let mut response = (status, Json(body)).into_response();
    append_cookies(&mut response, cookies);
    response
}

async fn auth_start(State(state): State<AppState>) -> Response {
    let config = state.config();
    let verifier = random_nonce();
    let oauth_state = generate_oauth_state(&config.secret_key_base, &verifier);
    let authorize_url = oauth2::authorize_url(config, &oauth_state);
    Html(oauth_start_page(
        config,
        &authorize_url,
        &oauth_state,
        &verifier,
    ))
    .into_response()
}

async fn oauth2_callback_page(
    State(state): State<AppState>,
    Query(query): Query<CallbackQuery>,
) -> Response {
    let config = state.config();
    Html(oauth_callback_page(
        config,
        query.code.as_deref(),
        query.state.as_deref(),
    ))
    .into_response()
}

async fn oauth2_callback_finish(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<CallbackFinishBody>,
) -> Response {
    let config = state.config();
    let base = &config.base_path;

    if headers
        .get(OAUTH_FINISH_HEADER)
        .and_then(|value| value.to_str().ok())
        != Some("1")
    {
        return oauth_finish_response(
            StatusCode::FORBIDDEN,
            &format!("{base}/login?error=oauth_failed"),
            &[],
        );
    }

    if !verify_oauth_state(&config.secret_key_base, &body.state, &body.verifier) {
        tracing::error!("OAuth2 state token is invalid, expired, or malformed");
        return oauth_finish_response(
            StatusCode::BAD_REQUEST,
            &format!("{base}/login?error=oauth_failed"),
            &[],
        );
    }

    let token = match oauth2::exchange_code(state.http_client(), config, &body.code).await {
        Ok(t) => t,
        Err(err) => {
            tracing::error!(%err, "OAuth2 token exchange failed");
            return oauth_finish_response(
                StatusCode::BAD_REQUEST,
                &format!("{base}/login?error=oauth_failed"),
                &[],
            );
        }
    };

    let user = match oauth2::fetch_user_info(state.http_client(), config, &token.access_token).await
    {
        Ok(u) => u,
        Err(err) => {
            tracing::error!(%err, "OAuth2 user info fetch failed");
            return oauth_finish_response(
                StatusCode::BAD_REQUEST,
                &format!("{base}/login?error=oauth_failed"),
                &[],
            );
        }
    };

    let temp_session = session::Session {
        user_id: user.id.clone(),
        access_token: token.access_token.clone(),
        created_at: now_seconds(),
        auth_method: SessionAuthMethod::OAuth,
    };
    let api_client = AdminApiClient::new(state.http_client(), config, &temp_session);
    if api_client.get_current_admin().await.is_err() {
        return oauth_finish_response(
            StatusCode::FORBIDDEN,
            &format!("{base}/login?error=missing_admin_acl"),
            &[],
        );
    }

    let session_cookie = session_cookie(
        config,
        &session::create_session(&user.id, &token.access_token, &config.secret_key_base),
    );

    let mut cookies = clear_cookie_values(SESSION_COOKIE_NAME, config);
    cookies.push(session_cookie);
    oauth_finish_response(
        StatusCode::OK,
        &format!("{}/", base.trim_end_matches('/')),
        &cookies,
    )
}

async fn logout(State(state): State<AppState>, headers: axum::http::HeaderMap) -> Response {
    let config = state.config();
    if let Some(session_value) = extract_cookie(&headers, SESSION_COOKIE_NAME)
        && let Some(session) = session::parse_session(&session_value, &config.secret_key_base)
    {
        let result = match session.auth_method {
            SessionAuthMethod::OAuth => {
                oauth2::revoke_token(state.http_client(), config, &session.access_token).await
                    .map_err(|error| error.to_string())
            }
            SessionAuthMethod::Password => {
                let api = AdminApiClient::new(state.http_client(), config, &session);
                api.send_void(Method::POST, "/auth/logout", None::<&Value>, None)
                    .await
                    .map_err(|error| error.to_string())
            }
        };
        if let Err(error) = result {
            tracing::warn!(%error, "admin sign-out could not revoke the API token");
        }
    }
    let mut cookies = clear_cookie_values(SESSION_COOKIE_NAME, config);
    cookies.extend(clear_cookie_values(PENDING_MFA_COOKIE_NAME, config));
    redirect_with_cookies(
        &format!("{}/login", config.base_path),
        &cookies,
    )
}

fn extract_cookie(headers: &axum::http::HeaderMap, name: &str) -> Option<String> {
    let cookie_header = headers.get(header::COOKIE)?.to_str().ok()?;
    let prefix = format!("{name}=");
    for pair in cookie_header.split(';') {
        let pair = pair.trim();
        if let Some(value) = pair.strip_prefix(&prefix) {
            let trimmed = value.trim();
            if !trimmed.is_empty() {
                return Some(trimmed.to_owned());
            }
        }
    }
    None
}

fn oauth_start_page(
    config: &AdminConfig,
    authorize_url: &str,
    state: &str,
    verifier: &str,
) -> String {
    let storage_key = json_string(OAUTH_FLOW_STORAGE_KEY);
    let authorize_url = json_string(authorize_url);
    let login_url = json_string(&format!("{}/login?error=oauth_failed", config.base_path));
    let state = json_string(state);
    let verifier = json_string(verifier);
    format!(
        r#"<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sidra Admin</title>
</head>
<body>
<p>Starting authentication...</p>
<script>
(function () {{
	var flow = {{state: {state}, verifier: {verifier}, createdAt: Date.now()}};
	try {{
		window.sessionStorage.setItem({storage_key}, JSON.stringify(flow));
		window.location.replace({authorize_url});
	}} catch (error) {{
		window.location.replace({login_url});
	}}
}})();
</script>
</body>
</html>"#
    )
}

fn oauth_callback_page(config: &AdminConfig, code: Option<&str>, state: Option<&str>) -> String {
    let storage_key = json_string(OAUTH_FLOW_STORAGE_KEY);
    let login_url = json_string(&format!("{}/login?error=oauth_failed", config.base_path));
    let code = json_string(code.unwrap_or_default());
    let state = json_string(state.unwrap_or_default());
    format!(
        r#"<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sidra Admin</title>
</head>
<body>
<p>Completing authentication...</p>
<script>
(function () {{
	var storageKey = {storage_key};
	var loginUrl = {login_url};
	var code = {code};
	var state = {state};
	function fail(clearFlow) {{
		if (clearFlow) {{
			try {{ window.sessionStorage.removeItem(storageKey); }} catch (error) {{}}
		}}
		window.location.replace(loginUrl);
	}}
	if (!code || !state) {{
		fail(false);
		return;
	}}
	var flow = null;
	try {{
		flow = JSON.parse(window.sessionStorage.getItem(storageKey) || 'null');
	}} catch (error) {{
		flow = null;
	}}
	if (!flow || flow.state !== state || !flow.verifier) {{
		fail(false);
		return;
	}}
	try {{ window.sessionStorage.removeItem(storageKey); }} catch (error) {{}}
	window.fetch(window.location.pathname, {{
		method: 'POST',
		credentials: 'same-origin',
		headers: {{
			'Content-Type': 'application/json',
			'X-Sidra-Admin-OAuth': '1'
		}},
		body: JSON.stringify({{code: code, state: state, verifier: flow.verifier}})
	}})
		.then(function (response) {{
			return response.json().catch(function () {{ return null; }});
		}})
		.then(function (body) {{
			window.location.replace((body && body.redirect_to) || loginUrl);
		}})
		.catch(function () {{
			fail(true);
		}});
}})();
</script>
</body>
</html>"#
    )
}

pub(crate) fn json_string(value: &str) -> String {
    serde_json::to_string(value)
        .expect("JSON string serialization cannot fail")
        .replace('<', "\\u003c")
        .replace('>', "\\u003e")
        .replace('&', "\\u0026")
        .replace('\u{2028}', "\\u2028")
        .replace('\u{2029}', "\\u2029")
}

fn redirect_with_cookies(url: &str, cookies: &[String]) -> Response {
    let mut response = Redirect::to(url).into_response();
    append_cookies(&mut response, cookies);
    response
}

fn oauth_finish_response(status: StatusCode, redirect_to: &str, cookies: &[String]) -> Response {
    let mut response = (
        status,
        Json(CallbackFinishResponse {
            redirect_to: redirect_to.to_owned(),
        }),
    )
        .into_response();
    append_cookies(&mut response, cookies);
    response
}

fn generate_oauth_state(secret_key: &str, verifier: &str) -> String {
    sign_oauth_state(secret_key, now_seconds(), random_state_nonce(), verifier)
}

fn sign_oauth_state(
    secret_key: &str,
    issued_at: u64,
    nonce: [u8; OAUTH_STATE_NONCE_BYTES],
    verifier: &str,
) -> String {
    let encoded_payload = encode_oauth_state_payload(issued_at, nonce, verifier);
    let signature = sign_oauth_state_payload(secret_key, &encoded_payload);
    format!("{encoded_payload}.{signature}")
}

fn verify_oauth_state(secret_key: &str, state: &str, verifier: &str) -> bool {
    let Some((payload, signature)) = state.rsplit_once('.') else {
        return false;
    };
    if !constant_time_eq(
        signature.as_bytes(),
        sign_oauth_state_payload(secret_key, payload).as_bytes(),
    ) {
        return false;
    }
    let Ok(decoded) = URL_SAFE_NO_PAD.decode(payload.as_bytes()) else {
        return false;
    };
    if decoded.len() != OAUTH_STATE_PAYLOAD_BYTES {
        return false;
    }
    let mut issued_at_bytes = [0u8; std::mem::size_of::<u64>()];
    issued_at_bytes.copy_from_slice(&decoded[..std::mem::size_of::<u64>()]);
    let issued_at = u64::from_be_bytes(issued_at_bytes);
    let verifier_hash_start = std::mem::size_of::<u64>() + OAUTH_STATE_NONCE_BYTES;
    let actual_verifier_hash = &decoded[verifier_hash_start..];
    if !constant_time_eq(
        actual_verifier_hash,
        verifier_hash_bytes(verifier).as_slice(),
    ) {
        return false;
    }
    let now = now_seconds();
    issued_at <= now && now - issued_at <= OAUTH_STATE_MAX_AGE_SECONDS
}

fn encode_oauth_state_payload(
    issued_at: u64,
    nonce: [u8; OAUTH_STATE_NONCE_BYTES],
    verifier: &str,
) -> String {
    let mut payload = Vec::with_capacity(OAUTH_STATE_PAYLOAD_BYTES);
    payload.extend_from_slice(&issued_at.to_be_bytes());
    payload.extend_from_slice(&nonce);
    payload.extend_from_slice(&verifier_hash_bytes(verifier));
    URL_SAFE_NO_PAD.encode(payload)
}

fn verifier_hash_bytes(verifier: &str) -> [u8; OAUTH_STATE_VERIFIER_HASH_BYTES] {
    let mut hasher = Sha256::new();
    hasher.update(b"sidra-admin-oauth-verifier:");
    hasher.update(verifier.as_bytes());
    let digest = hasher.finalize();
    let mut bytes = [0u8; OAUTH_STATE_VERIFIER_HASH_BYTES];
    bytes.copy_from_slice(&digest);
    bytes
}

fn sign_oauth_state_payload(secret_key: &str, payload: &str) -> String {
    let mut mac =
        HmacSha256::new_from_slice(secret_key.as_bytes()).expect("HMAC can take key of any size");
    mac.update(b"sidra-admin-oauth-state:");
    mac.update(payload.as_bytes());
    URL_SAFE_NO_PAD.encode(mac.finalize().into_bytes())
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (left, right) in a.iter().zip(b.iter()) {
        diff |= left ^ right;
    }
    diff == 0
}

fn random_nonce() -> String {
    let mut rng = rand::rng();
    let bytes: [u8; 32] = rng.random();
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn random_state_nonce() -> [u8; OAUTH_STATE_NONCE_BYTES] {
    rand::rng().random()
}

fn now_seconds() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system clock before Unix epoch")
        .as_secs()
}

#[cfg(test)]
mod tests {
    use super::*;

    const SECRET: &str = "test-admin-state-secret";
    const VERIFIER: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

    #[test]
    fn generated_oauth_state_verifies() {
        let state = generate_oauth_state(SECRET, VERIFIER);
        assert!(verify_oauth_state(SECRET, &state, VERIFIER));
    }

    #[test]
    fn generated_oauth_state_fits_api_state_limit() {
        let state = generate_oauth_state(SECRET, VERIFIER);
        assert!(state.len() <= 256, "state length was {}", state.len());
    }

    #[test]
    fn oauth_state_rejects_tampering() {
        let mut state = generate_oauth_state(SECRET, VERIFIER);
        let last = state.pop().unwrap();
        state.push(if last == 'A' { 'B' } else { 'A' });
        assert!(!verify_oauth_state(SECRET, &state, VERIFIER));
    }

    #[test]
    fn oauth_state_rejects_wrong_secret() {
        let state = generate_oauth_state(SECRET, VERIFIER);
        assert!(!verify_oauth_state("different-secret", &state, VERIFIER));
    }

    #[test]
    fn oauth_state_rejects_wrong_verifier() {
        let state = generate_oauth_state(SECRET, VERIFIER);
        assert!(!verify_oauth_state(
            SECRET,
            &state,
            "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210"
        ));
    }

    #[test]
    fn oauth_state_rejects_expired_payloads() {
        let issued_at = now_seconds().saturating_sub(OAUTH_STATE_MAX_AGE_SECONDS + 1);
        let state = sign_oauth_state(SECRET, issued_at, random_state_nonce(), VERIFIER);
        assert!(!verify_oauth_state(SECRET, &state, VERIFIER));
    }

    #[test]
    fn oauth_state_rejects_future_payloads() {
        let issued_at = now_seconds() + 1;
        let state = sign_oauth_state(SECRET, issued_at, random_state_nonce(), VERIFIER);
        assert!(!verify_oauth_state(SECRET, &state, VERIFIER));
    }

    #[test]
    fn json_string_is_safe_inside_script_tags() {
        let encoded = json_string("</script><script>alert(1)</script>");
        assert!(!encoded.contains("</script>"));
        assert!(encoded.contains("\\u003c/script\\u003e"));
    }
}
