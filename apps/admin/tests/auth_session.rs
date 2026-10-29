// SPDX-License-Identifier: AGPL-3.0-or-later
#![recursion_limit = "256"]

use axum::{
    Json, Router,
    body::{Body, to_bytes},
    extract::State,
    http::{HeaderMap, Method, Request, StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use serde_json::{Value, json};
use sidra_admin::{
    build_router,
    config::{AdminConfig, ProxyConfig},
    session::{self, create_csrf_token},
};
use std::sync::{Arc, Mutex};
use tokio::net::TcpListener;
use tower::ServiceExt;

const SECRET: &str = "admin-session-test-secret";
const USER_ID: &str = "1500000000000000001";
const ACCESS_TOKEN: &str = "admin-password-access-token";

#[tokio::test]
async fn password_session_sign_out_revokes_api_token_and_clears_the_cookie() {
    let mock = MockApi::default();
    let (api_endpoint, api_server) = spawn_api(mock.clone()).await;

    let app = build_router(config(api_endpoint));
    let session_cookie = session::create_password_session(USER_ID, ACCESS_TOKEN, SECRET);
    let csrf = create_csrf_token(USER_ID, SECRET);
    let response = app
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/logout")
                .header(header::ORIGIN, "https://admin.example.test")
                .header(
                    header::COOKIE,
                    format!("admin_session={session_cookie}; csrf_token={csrf}"),
                )
                .header("x-csrf-token", csrf)
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();

    assert_eq!(response.status(), StatusCode::SEE_OTHER);
    assert_eq!(response.headers().get(header::LOCATION).unwrap(), "/login");
    assert!(
        response
            .headers()
            .get_all(header::SET_COOKIE)
            .iter()
            .any(|cookie| {
                cookie.to_str().is_ok_and(|value| {
                    value.starts_with("admin_session=; ") && value.contains("Max-Age=0")
                })
            })
    );
    assert_eq!(
        mock.revoked_authorization.lock().unwrap().as_deref(),
        Some("Bearer admin-password-access-token")
    );

    api_server.abort();
}

#[tokio::test]
async fn invalid_password_credentials_do_not_create_an_admin_session() {
    let mock = MockApi {
        login_status: StatusCode::UNAUTHORIZED,
        ..MockApi::default()
    };
    let (api_endpoint, api_server) = spawn_api(mock.clone()).await;
    let response = login_request(api_endpoint, "operator", "wrong-password").await;

    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    assert!(String::from_utf8_lossy(&body).contains("username or email and password do not match"));
    assert!(
        mock.login_body
            .lock()
            .unwrap()
            .as_ref()
            .is_some_and(|body| {
                body["login"] == "operator" && body["password"] == "wrong-password"
            })
    );

    api_server.abort();
}

#[tokio::test]
async fn password_sign_in_sets_a_session_only_after_admin_access_is_verified() {
    let mock = MockApi::default();
    let (api_endpoint, api_server) = spawn_api(mock.clone()).await;
    let response = login_request(api_endpoint, "admin@example.test", "correct-password").await;

    let status = response.status();
    let headers = response.headers().clone();
    let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    assert_eq!(status, StatusCode::OK, "{}", String::from_utf8_lossy(&body));
    let session_cookie = headers
        .get_all(header::SET_COOKIE)
        .iter()
        .filter_map(|value| value.to_str().ok())
        .find_map(|value| {
            value
                .strip_prefix("admin_session=")?
                .split(';')
                .next()
                .filter(|cookie| !cookie.is_empty())
        })
        .expect("admin session cookie is returned");
    let session = session::parse_session(session_cookie, SECRET).expect("session cookie is signed");
    assert_eq!(session.user_id, USER_ID);
    assert_eq!(session.auth_method, session::SessionAuthMethod::Password);
    assert_eq!(session.access_token, ACCESS_TOKEN);

    api_server.abort();
}

#[tokio::test]
async fn password_sign_in_rejects_and_revokes_an_account_without_admin_access() {
    let mock = MockApi {
        admin_status: StatusCode::FORBIDDEN,
        ..MockApi::default()
    };
    let (api_endpoint, api_server) = spawn_api(mock.clone()).await;
    let response = login_request(api_endpoint, "regular-user", "correct-password").await;

    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    assert!(
        !response
            .headers()
            .get_all(header::SET_COOKIE)
            .iter()
            .any(|cookie| {
                cookie.to_str().is_ok_and(|value| {
                    value.starts_with("admin_session=") && !value.contains("Max-Age=0")
                })
            })
    );
    assert_eq!(
        mock.revoked_authorization.lock().unwrap().as_deref(),
        Some("Bearer admin-password-access-token")
    );

    api_server.abort();
}

async fn capture_api_logout(State(mock): State<MockApi>, headers: HeaderMap) -> StatusCode {
    *mock.revoked_authorization.lock().unwrap() = headers
        .get(header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .map(str::to_owned);
    StatusCode::NO_CONTENT
}

#[derive(Clone)]
struct MockApi {
    login_status: StatusCode,
    admin_status: StatusCode,
    login_body: Arc<Mutex<Option<Value>>>,
    revoked_authorization: Arc<Mutex<Option<String>>>,
}

impl Default for MockApi {
    fn default() -> Self {
        Self {
            login_status: StatusCode::OK,
            admin_status: StatusCode::OK,
            login_body: Arc::new(Mutex::new(None)),
            revoked_authorization: Arc::new(Mutex::new(None)),
        }
    }
}

async fn capture_api_login(State(mock): State<MockApi>, Json(body): Json<Value>) -> Response {
    *mock.login_body.lock().unwrap() = Some(body);
    if mock.login_status.is_success() {
        Json(json!({"token": ACCESS_TOKEN, "user_id": USER_ID})).into_response()
    } else {
        (
            mock.login_status,
            Json(json!({"code": "INVALID_CREDENTIALS", "message": "invalid"})),
        )
            .into_response()
    }
}

async fn current_admin(State(mock): State<MockApi>) -> Response {
    if mock.admin_status.is_success() {
        Json(json!({
            "user": admin_user()
        }))
        .into_response()
    } else {
        mock.admin_status.into_response()
    }
}

fn admin_user() -> Value {
    json!({
        "id": USER_ID,
        "username": "admin",
        "discriminator": 0,
        "avatar": null,
        "banner": null,
        "email": "admin@example.test",
        "email_verified": true,
        "email_bounced": false,
        "global_name": "Admin",
        "bio": null,
        "pronouns": null,
        "accent_color": null,
        "date_of_birth": null,
        "locale": "en-US",
        "acls": ["*"],
        "traits": [],
        "flags": "0",
        "premium_flags": 0,
        "bot": false,
        "system": false,
        "premium_type": null,
        "premium_since": null,
        "premium_until": null,
        "premium_grace_ends_at": null,
        "premium_lifetime_sequence": null,
        "account_tier": null,
        "date_of_birth_required": false,
        "has_password": true,
        "claimed": true,
        "has_totp": false,
        "authenticator_types": [],
        "temp_banned_until": null,
        "pending_deletion_at": null,
        "pending_bulk_message_deletion_at": null,
        "deletion_reason_code": null,
        "deletion_public_reason": null,
        "deletion_audit_log_reason": null,
        "deletion_scheduled_by": null,
        "deletion_scheduled_at": null,
        "enforcement_decision_id": null,
        "last_active_at": null,
        "last_active_ip": null,
        "last_active_ip_reverse": null,
        "last_active_location": null
    })
}

async fn spawn_api(mock: MockApi) -> (String, tokio::task::JoinHandle<()>) {
    let api = Router::new()
        .route("/auth/login", post(capture_api_login))
        .route("/auth/logout", post(capture_api_logout))
        .route("/admin/users/@me", get(current_admin))
        .fallback(capture_unexpected_path)
        .with_state(mock);
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let api_endpoint = format!("http://{}", listener.local_addr().unwrap());
    let server = tokio::spawn(async move { axum::serve(listener, api).await.unwrap() });
    (api_endpoint, server)
}

async fn capture_unexpected_path(State(_mock): State<MockApi>) -> StatusCode {
    StatusCode::NOT_FOUND
}

async fn login_request(api_endpoint: String, identifier: &str, password: &str) -> Response {
    let app = build_router(config(api_endpoint));
    let csrf = create_csrf_token("", SECRET);
    app.oneshot(
        Request::builder()
            .method(Method::POST)
            .uri("/auth/password/login")
            .header(header::ORIGIN, "https://admin.example.test")
            .header(header::COOKIE, format!("csrf_token={csrf}"))
            .header("x-csrf-token", csrf)
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(
                json!({"identifier": identifier, "password": password}).to_string(),
            ))
            .unwrap(),
    )
    .await
    .unwrap()
}

fn config(api_endpoint: String) -> AdminConfig {
    AdminConfig {
        host: "127.0.0.1".to_owned(),
        port: 3020,
        secret_key_base: SECRET.to_owned(),
        base_path: String::new(),
        api_endpoint,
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
