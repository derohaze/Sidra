// SPDX-License-Identifier: AGPL-3.0-or-later

use crate::paths::ROOT;
use std::path::PathBuf;

pub const LOOPBACK_HOST: &str = "127.0.0.1";
pub const ANY_HOST: &str = "0.0.0.0";

pub const DEV_PROXY_PORT: u16 = 8088;
pub const DEV_PROXY_GATEWAY_PORTS_ENV: &str = "SIDRA_DEV_PROXY_GATEWAY_PORTS";
pub const SIDRA_SERVICE_PORT: u16 = 3010;
pub const APP_PORT: u16 = 3000;
pub const APP_PROXY_PORT: u16 = 8773;
pub const ADMIN_UI_PORT: u16 = 3020;
pub const ADMIN_PORT: u16 = 3021;
pub const API_PORT: u16 = 8080;
pub const GATEWAY_PORT: u16 = 8771;
pub const MEDIA_PROXY_PORT: u16 = 8082;
pub const PUSH_PORT: u16 = 8126;
pub const LIVEKIT_PORT: u16 = 7880;
pub const DEVMAIL_PORT: u16 = 8025;

pub const LOCAL_APP_URL: &str = "http://localhost:8088";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProxyRoute {
    pub prefix: &'static str,
    pub host: &'static str,
    pub port: u16,
    pub strip_prefix: bool,
    pub alternate_ports: &'static [u16],
}

pub const APP_HMR_ROUTE: ProxyRoute = ProxyRoute {
    prefix: "/@rspack-hmr",
    host: LOOPBACK_HOST,
    port: APP_PORT,
    strip_prefix: false,
    alternate_ports: &[],
};

pub const PROXY_ROUTES: &[ProxyRoute] = &[
    ProxyRoute {
        prefix: "/api",
        host: LOOPBACK_HOST,
        port: API_PORT,
        strip_prefix: true,
        alternate_ports: &[],
    },
    ProxyRoute {
        prefix: "/gateway",
        host: LOOPBACK_HOST,
        port: GATEWAY_PORT,
        strip_prefix: true,
        alternate_ports: &[8772, 8774],
    },
    ProxyRoute {
        prefix: "/media",
        host: LOOPBACK_HOST,
        port: MEDIA_PROXY_PORT,
        strip_prefix: true,
        alternate_ports: &[],
    },
    ProxyRoute {
        prefix: "/cosmetics",
        host: LOOPBACK_HOST,
        port: API_PORT,
        strip_prefix: false,
        alternate_ports: &[],
    },
    ProxyRoute {
        prefix: "/sidra-uploads",
        host: LOOPBACK_HOST,
        port: 8333,
        strip_prefix: false,
        alternate_ports: &[],
    },
    ProxyRoute {
        prefix: "/livekit",
        host: "livekit",
        port: LIVEKIT_PORT,
        strip_prefix: true,
        alternate_ports: &[],
    },
    ProxyRoute {
        prefix: "/devmail",
        host: "mailpit",
        port: DEVMAIL_PORT,
        strip_prefix: false,
        alternate_ports: &[],
    },
    ProxyRoute {
        prefix: "/sidra",
        host: "sidra-service",
        port: SIDRA_SERVICE_PORT,
        strip_prefix: true,
        alternate_ports: &[],
    },
    ProxyRoute {
        prefix: "/ws",
        host: LOOPBACK_HOST,
        port: APP_PORT,
        strip_prefix: false,
        alternate_ports: &[],
    },
    ProxyRoute {
        prefix: "/assets",
        host: LOOPBACK_HOST,
        port: APP_PORT,
        strip_prefix: false,
        alternate_ports: &[],
    },
    ProxyRoute {
        prefix: "/lazy-compilation-using-",
        host: LOOPBACK_HOST,
        port: APP_PORT,
        strip_prefix: false,
        alternate_ports: &[],
    },
    ProxyRoute {
        prefix: "/manifest.json",
        host: LOOPBACK_HOST,
        port: APP_PORT,
        strip_prefix: false,
        alternate_ports: &[],
    },
    ProxyRoute {
        prefix: "/browserconfig.xml",
        host: LOOPBACK_HOST,
        port: APP_PORT,
        strip_prefix: false,
        alternate_ports: &[],
    },
    ProxyRoute {
        prefix: "/robots.txt",
        host: LOOPBACK_HOST,
        port: APP_PORT,
        strip_prefix: false,
        alternate_ports: &[],
    },
    ProxyRoute {
        prefix: "/sw.js",
        host: LOOPBACK_HOST,
        port: APP_PORT,
        strip_prefix: false,
        alternate_ports: &[],
    },
    ProxyRoute {
        prefix: "/sw.js.map",
        host: LOOPBACK_HOST,
        port: APP_PORT,
        strip_prefix: false,
        alternate_ports: &[],
    },
    ProxyRoute {
        prefix: "/version.json",
        host: LOOPBACK_HOST,
        port: APP_PORT,
        strip_prefix: false,
        alternate_ports: &[],
    },
    ProxyRoute {
        prefix: "/",
        host: LOOPBACK_HOST,
        port: APP_PROXY_PORT,
        strip_prefix: false,
        alternate_ports: &[],
    },
];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RustServiceSpec {
    pub name: &'static str,
    pub package: &'static str,
    pub path: PathBuf,
    pub port_base: u16,
}

pub fn rust_services() -> Vec<RustServiceSpec> {
    vec![
        RustServiceSpec {
            name: "gifs",
            package: "sidra-gifs",
            path: ROOT.join("services/gifs"),
            port_base: 8110,
        },
        RustServiceSpec {
            name: "messages",
            package: "sidra-messages",
            path: ROOT.join("services/messages"),
            port_base: 8112,
        },
        RustServiceSpec {
            name: "snowflakes",
            package: "sidra-snowflakes",
            path: ROOT.join("services/snowflakes"),
            port_base: 8120,
        },
        RustServiceSpec {
            name: "unfurl",
            package: "sidra-unfurl",
            path: ROOT.join("services/unfurl"),
            port_base: 8122,
        },
        RustServiceSpec {
            name: "users",
            package: "sidra-users",
            path: ROOT.join("services/users"),
            port_base: 8124,
        },
    ]
}

#[cfg(test)]
mod tests {
    use super::rust_services;
    use crate::paths::ROOT;

    #[test]
    fn gifs_service_uses_moved_workspace_path() {
        let service = rust_services()
            .into_iter()
            .find(|service| service.name == "gifs")
            .expect("gifs service is registered");

        assert_eq!(service.path, ROOT.join("services/gifs"));
        assert!(service.path.join("Cargo.toml").is_file());
    }

    #[test]
    fn unfurl_service_uses_moved_workspace_path() {
        let service = rust_services()
            .into_iter()
            .find(|service| service.name == "unfurl")
            .expect("unfurl service is registered");

        assert_eq!(service.path, ROOT.join("services/unfurl"));
        assert!(service.path.join("Cargo.toml").is_file());
    }

    #[test]
    fn users_service_uses_moved_workspace_path() {
        let service = rust_services()
            .into_iter()
            .find(|service| service.name == "users")
            .expect("users service is registered");

        assert_eq!(service.path, ROOT.join("services/users"));
        assert!(service.path.join("Cargo.toml").is_file());
    }

    #[test]
    fn messages_service_uses_moved_workspace_path() {
        let service = rust_services()
            .into_iter()
            .find(|service| service.name == "messages")
            .expect("messages service is registered");

        assert_eq!(service.path, ROOT.join("services/messages"));
        assert!(service.path.join("Cargo.toml").is_file());
    }

    #[test]
    fn snowflakes_service_uses_moved_workspace_path() {
        let service = rust_services()
            .into_iter()
            .find(|service| service.name == "snowflakes")
            .expect("snowflakes service is registered");

        assert_eq!(service.path, ROOT.join("services/snowflakes"));
        assert!(service.path.join("Cargo.toml").is_file());
    }
}
