// SPDX-License-Identifier: AGPL-3.0-or-later

use crate::{fonts, middleware::auth::AuthContext, middleware::csrf::CsrfToken, state::AppState};
use axum::{
    body::{Body, HttpBody},
    extract::{Extension, Path, Request, State},
    http::{Method, StatusCode, header},
    response::{IntoResponse, Response},
};
use reqwest::header::{AUTHORIZATION, CONTENT_TYPE, HeaderValue};
use url::Url;

include!(concat!(env!("OUT_DIR"), "/admin_ui_assets.rs"));

const DEFAULT_RUNTIME_CONFIG: &str =
    r#"{"basePath":"","fontStylesheet":"","csrfToken":"","authenticated":false,"availableAcls":[]}"#;
const IMMUTABLE_CACHE_CONTROL: &str = "public, max-age=31536000, immutable";

pub async fn index(
    State(state): State<AppState>,
    Extension(csrf): Extension<CsrfToken>,
    Extension(auth): Extension<AuthContext>,
) -> Response {
    let admin_acls = auth
        .admin_user
        .as_ref()
        .map(|user| user.acls.as_slice())
        .unwrap_or(&[]);
    let available_acls = crate::acl::ALL_ACLS
        .iter()
        .copied()
        .filter(|acl| crate::acl::has_permission(admin_acls, acl))
        .collect::<Vec<_>>();
    render_ui_index(&state, &csrf, true, &available_acls)
}

pub(crate) fn login_index_html(state: &AppState, csrf: &CsrfToken) -> Response {
    render_ui_index(state, csrf, false, &[])
}

fn render_ui_index(
    state: &AppState,
    csrf: &CsrfToken,
    authenticated: bool,
    available_acls: &[&str],
) -> Response {
    let Some((_, _, bytes)) = find_asset("index.html") else {
        return StatusCode::SERVICE_UNAVAILABLE.into_response();
    };
    let mut html = String::from_utf8_lossy(bytes).into_owned();
    let base_path = state.config().base_path.trim_end_matches('/');
    let config = serde_json::json!({
        "basePath": base_path,
        "fontStylesheet": format!(
            "{base_path}/static/fonts/{}",
            fonts::STYLESHEET_FILE_NAME
        ),
        "csrfToken": csrf.0.clone(),
        "authenticated": authenticated,
        "availableAcls": available_acls,
    });
    let config = match serde_json::to_string(&config) {
        Ok(config) => config
            .replace('<', "\\u003c")
            .replace('>', "\\u003e")
            .replace('&', "\\u0026"),
        Err(error) => {
            tracing::error!(%error, "failed to serialize admin UI runtime configuration");
            return StatusCode::INTERNAL_SERVER_ERROR.into_response();
        }
    };
    html = html.replace(DEFAULT_RUNTIME_CONFIG, &config);
    html = html.replace("\"/static/admin/", &format!("\"{base_path}/static/admin/"));

    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "text/html; charset=utf-8")
        .header(header::CACHE_CONTROL, "no-store")
        .body(Body::from(html))
        .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
}

pub async fn asset(Path(path): Path<String>) -> Response {
    let Some((_, content_type, bytes)) = find_asset(&path) else {
        return StatusCode::NOT_FOUND.into_response();
    };
    let cache_control = if path.starts_with("assets/") {
        IMMUTABLE_CACHE_CONTROL
    } else {
        "public, max-age=3600"
    };

    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, content_type)
        .header(header::CACHE_CONTROL, cache_control)
        .body(Body::from(bytes))
        .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
}

pub async fn api_proxy(State(state): State<AppState>, request: Request) -> Response {
    if !matches!(
        *request.method(),
        Method::GET | Method::POST | Method::PUT | Method::PATCH | Method::DELETE
    ) {
        return StatusCode::METHOD_NOT_ALLOWED.into_response();
    }
    let uri = request.uri().clone();
    let Some(path) = uri.path().strip_prefix("/api/admin/") else {
        return StatusCode::BAD_REQUEST.into_response();
    };
    if !valid_admin_api_path(path) {
        return StatusCode::BAD_REQUEST.into_response();
    }
    let Some(auth) = request.extensions().get::<AuthContext>() else {
        return StatusCode::UNAUTHORIZED.into_response();
    };
    let session = auth.session.clone();
    let method = request.method().clone();
    let (parts, body) = request.into_parts();
    let api_url = match admin_api_url(state.config(), path, uri.query()) {
        Ok(url) => url,
        Err(error) => {
            tracing::error!(%error, "failed to build admin API proxy URL");
            return StatusCode::BAD_GATEWAY.into_response();
        }
    };
    let authorization = match HeaderValue::from_str(&format!("Bearer {}", session.access_token)) {
        Ok(value) => value,
        Err(_) => return StatusCode::UNAUTHORIZED.into_response(),
    };
    let mut builder = state
        .http_client()
        .request(method, api_url)
        .header(AUTHORIZATION, authorization);
    builder = crate::api::client::with_proxy_client_ip_header(builder, state.config());

    if let Some(value) = parts.headers.get(CONTENT_TYPE) {
        builder = builder.header(CONTENT_TYPE, value);
    }
    if let Some(value) = parts.headers.get("x-audit-log-reason") {
        builder = builder.header("x-audit-log-reason", value);
    }
    if !body.is_end_stream() {
        builder = builder.body(reqwest::Body::wrap_stream(body.into_data_stream()));
    }

    let upstream = match builder.send().await {
        Ok(response) => response,
        Err(error) => {
            tracing::warn!(%error, api_path = %path, "admin API proxy request failed");
            return StatusCode::BAD_GATEWAY.into_response();
        }
    };
    let status = upstream.status();
    let headers = upstream.headers().clone();
    let mut response = Response::builder().status(status);
    for name in [
        header::CONTENT_TYPE,
        header::CONTENT_DISPOSITION,
        header::CACHE_CONTROL,
        header::RETRY_AFTER,
    ] {
        if let Some(value) = headers.get(&name) {
            response = response.header(name, value);
        }
    }
    response
        .body(Body::from_stream(upstream.bytes_stream()))
        .unwrap_or_else(|_| StatusCode::BAD_GATEWAY.into_response())
}

pub fn valid_admin_api_path(path: &str) -> bool {
    !path.is_empty()
        && !path.contains('\\')
        && !path.contains('\0')
        && path.split('/').all(|segment| {
            if segment.is_empty() {
                return false;
            }
            let Ok(decoded) = urlencoding::decode(segment) else {
                return false;
            };
            !matches!(decoded.as_ref(), "." | "..")
                && !decoded.contains('\\')
                && !decoded.contains('\0')
        })
}

fn admin_api_url(
    config: &crate::config::AdminConfig,
    path: &str,
    query: Option<&str>,
) -> Result<Url, url::ParseError> {
    let base = config.api_endpoint.trim_end_matches('/');
    let mut url = Url::parse(&format!("{base}/admin/{path}"))?;
    url.set_query(query);
    Ok(url)
}

fn find_asset(path: &str) -> Option<(&'static str, &'static str, &'static [u8])> {
    ADMIN_UI_ASSETS
        .iter()
        .find(|(asset_path, _, _)| *asset_path == path)
        .copied()
}

#[cfg(test)]
mod tests {
    use super::{admin_api_url, valid_admin_api_path};
    use crate::config::{AdminConfig, ProxyConfig};

    fn config(api_endpoint: &str) -> AdminConfig {
        AdminConfig {
            host: "127.0.0.1".to_owned(),
            port: 3020,
            secret_key_base: "test-secret".to_owned(),
            base_path: "/admin".to_owned(),
            api_endpoint: api_endpoint.to_owned(),
            api_public_endpoint: String::new(),
            media_endpoint: String::new(),
            static_cdn_endpoint: String::new(),
            reports_bucket_origin: String::new(),
            admin_endpoint: "https://admin.example.test".to_owned(),
            web_app_endpoint: String::new(),
            oauth_client_id: String::new(),
            oauth_client_secret: String::new(),
            oauth_redirect_uri: String::new(),
            build_version: "test".to_owned(),
            self_hosted: false,
            proxy: ProxyConfig {
                trust_client_ip_header: false,
                client_ip_header_name: String::new(),
            },
        }
    }

    #[test]
    fn admin_api_path_rejects_traversal_and_separators() {
        assert!(valid_admin_api_path("users/123/sessions"));
        assert!(!valid_admin_api_path("../users"));
        assert!(!valid_admin_api_path("%2e%2e/users"));
        assert!(!valid_admin_api_path("users//123"));
        assert!(!valid_admin_api_path("users\\123"));
        assert!(valid_admin_api_path("blocklist/url/example%2Fpath"));
    }

    #[test]
    fn api_url_keeps_the_admin_service_base_path_and_query() {
        let url = admin_api_url(
            &config("https://api.example.test/v1/"),
            "users",
            Some("query=a%20b&limit=25"),
        )
        .expect("valid API URL");
        assert_eq!(
            url.as_str(),
            "https://api.example.test/v1/admin/users?query=a%20b&limit=25"
        );
    }
}
