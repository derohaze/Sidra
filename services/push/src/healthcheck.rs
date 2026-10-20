// SPDX-License-Identifier: AGPL-3.0-or-later

pub async fn run(mode: crate::config::Mode) -> anyhow::Result<()> {
    sidra_common::healthcheck::run(
        sidra_common::config::env_value("SIDRA_PUSH_SERVICE_HOST").as_deref(),
        sidra_common::config::env_value("SIDRA_PUSH_SERVICE_PORT").as_deref(),
        "SIDRA_PUSH_SERVICE_HOST",
        "SIDRA_PUSH_SERVICE_PORT",
        mode.default_port(),
    )
    .await
}
