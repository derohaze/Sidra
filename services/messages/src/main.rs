// SPDX-License-Identifier: AGPL-3.0-or-later

use sidra_messages::router_impl::MessagesRouter;
use sidra_messages::shard_impl::MessagesShard;
use sidra_svc::config::{DatabaseBackend, Mode, ServiceConfig};
use sidra_svc::transport::NatsTransport;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    sidra_svc::init_tracing();
    let config = ServiceConfig::from_env()?;
    let transport =
        NatsTransport::connect(&config.nats_url, config.nats_auth_token.as_deref()).await?;

    tracing::info!(
        service = config.service_name,
        mode = ?config.mode,
        shard_id = config.shard_id,
        shard_count = config.shard_count,
        listen_addr = %config.listen_addr,
        "starting messages service"
    );

    match config.mode {
        Mode::Router => {
            let router = MessagesRouter::new();
            sidra_svc::router::run_router(&config, router, transport).await
        }
        Mode::Shard => {
            let shard = match config.database_backend {
                DatabaseBackend::Postgres => {
                    let postgres_config =
                        sidra_svc::postgres::PostgresConfig::from_service_config(&config);
                    let pool = sidra_svc::postgres::connect(&postgres_config).await?;
                    let kv = sidra_svc::postgres::KvClient::new(pool, &postgres_config)?;
                    MessagesShard::new_postgres(kv, transport.clone())?
                }
                DatabaseBackend::Cassandra => {
                    #[cfg(feature = "scylla")]
                    {
                        let scylla_config =
                            sidra_svc::scylla::ScyllaConfig::from_service_config(&config);
                        let db = sidra_svc::scylla::connect(&scylla_config).await?;
                        MessagesShard::new_scylla(db, transport.clone()).await?
                    }
                    #[cfg(not(feature = "scylla"))]
                    {
                        anyhow::bail!(
                            "SIDRA_DATABASE_BACKEND=cassandra requires the scylla feature"
                        );
                    }
                }
            };
            sidra_svc::shard::run_shard(&config, shard, transport).await
        }
    }
}
