//! Periodic heartbeat: tells the server the device is alive and describes it.

use std::time::{Duration, SystemTime, UNIX_EPOCH};

use async_nats::Client;
use serde::Serialize;
use tokio::time::MissedTickBehavior;
use tracing::{debug, warn};

use crate::{subjects, system};

/// JSON payload published on `fl.dev.<deviceId>.heartbeat`.
#[derive(Debug, Serialize)]
pub struct Heartbeat {
    pub device_id: String,
    pub hostname: String,
    /// Operating system family, e.g. "linux".
    pub os: &'static str,
    /// Human-readable OS name, e.g. "Debian GNU/Linux 13 (trixie)".
    pub os_version: Option<String>,
    /// CPU architecture, e.g. "x86_64" or "aarch64".
    pub arch: &'static str,
    /// System uptime in seconds.
    pub uptime_secs: Option<u64>,
    pub agent_version: &'static str,
    /// Unix timestamp (milliseconds) when the heartbeat was created.
    pub sent_at_ms: u64,
}

impl Heartbeat {
    pub fn collect(device_id: &str) -> Self {
        Self {
            device_id: device_id.to_owned(),
            hostname: system::hostname(),
            os: std::env::consts::OS,
            os_version: system::os_pretty_name(),
            arch: std::env::consts::ARCH,
            uptime_secs: system::uptime_secs(),
            agent_version: env!("CARGO_PKG_VERSION"),
            sent_at_ms: unix_millis(),
        }
    }
}

/// Publishes a heartbeat every `interval` until the task is cancelled.
pub async fn run(client: Client, device_id: String, interval: Duration) {
    let subject = subjects::heartbeat(&device_id);
    let mut ticker = tokio::time::interval(interval);
    // If the process was paused (e.g. a slow device), don't fire a burst of
    // catch-up heartbeats; just continue on the regular schedule.
    ticker.set_missed_tick_behavior(MissedTickBehavior::Skip);

    loop {
        ticker.tick().await;

        let heartbeat = Heartbeat::collect(&device_id);
        let payload = match serde_json::to_vec(&heartbeat) {
            Ok(payload) => payload,
            Err(err) => {
                warn!(%err, "failed to serialize heartbeat");
                continue;
            }
        };

        match client.publish(subject.clone(), payload.into()).await {
            Ok(()) => debug!(%subject, "heartbeat sent"),
            Err(err) => warn!(%err, "failed to publish heartbeat"),
        }
    }
}

fn unix_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn heartbeat_serializes_with_expected_fields() {
        let json = serde_json::to_value(Heartbeat::collect("dev-1")).unwrap();

        assert_eq!(json["device_id"], "dev-1");
        assert_eq!(json["os"], std::env::consts::OS);
        assert_eq!(json["arch"], std::env::consts::ARCH);
        for field in [
            "hostname",
            "os_version",
            "uptime_secs",
            "agent_version",
            "sent_at_ms",
        ] {
            assert!(json.get(field).is_some(), "missing field {field}");
        }
    }
}
