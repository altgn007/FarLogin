//! FLNode — the FarLogin device agent.
//!
//! Connects outbound to a NATS server, publishes periodic heartbeats and
//! serves interactive terminal sessions through a PTY.

mod config;
mod heartbeat;
mod nats;
mod pty;
mod session;
mod subjects;
mod system;

use std::time::Duration;

use anyhow::Result;
use clap::Parser;
use tracing::info;
use tracing_subscriber::EnvFilter;

use crate::config::{Cli, Config};
use crate::session::SessionManager;

#[tokio::main]
async fn main() -> Result<()> {
    // Log level is controlled with RUST_LOG (e.g. RUST_LOG=flnode=debug).
    // By default the NATS client library only reports warnings, since this
    // agent already logs connection events itself.
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| "info,async_nats=warn".into()),
        )
        .init();

    let config = Config::load(Cli::parse())?;
    info!(
        device_id = %config.device_id,
        nats_url = %config.nats_url,
        version = env!("CARGO_PKG_VERSION"),
        "starting FLNode"
    );

    let client = nats::connect(&config.nats_url, &config.device_id).await?;
    let sessions = SessionManager::new(
        client.clone(),
        config.device_id.clone(),
        config.shell.clone(),
        config.max_sessions,
    );

    tokio::select! {
        () = heartbeat::run(client.clone(), config.device_id.clone(), config.heartbeat_interval) => {}
        result = sessions.run() => result?,
        () = shutdown_signal() => info!("shutdown signal received"),
    }

    // Deliver anything still buffered, but don't hang if NATS is unreachable.
    let _ = tokio::time::timeout(Duration::from_secs(2), client.flush()).await;
    info!("FLNode stopped");
    Ok(())
}

/// Resolves on Ctrl+C, or on SIGTERM (sent by `docker stop` / systemd) on Unix.
async fn shutdown_signal() {
    let ctrl_c = async {
        tokio::signal::ctrl_c()
            .await
            .expect("failed to install Ctrl+C handler");
    };

    #[cfg(unix)]
    let terminate = async {
        tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
            .expect("failed to install SIGTERM handler")
            .recv()
            .await;
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        () = ctrl_c => {}
        () = terminate => {}
    }
}
