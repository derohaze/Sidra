// SPDX-License-Identifier: AGPL-3.0-or-later

pub async fn run() -> anyhow::Result<()> {
    sidra_common::healthcheck::run(
        sidra_common::config::env_value("SIDRA_MEDIA_PROXY_HOST").as_deref(),
        sidra_common::config::env_value("SIDRA_MEDIA_PROXY_PORT").as_deref(),
        "SIDRA_MEDIA_PROXY_HOST",
        "SIDRA_MEDIA_PROXY_PORT",
        8080,
    )
    .await
}
