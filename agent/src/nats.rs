//! NATS connection setup.

use std::path::Path;
use std::time::Duration;

use anyhow::{Context, Result};
use async_nats::{Client, ConnectOptions, Event};
use tracing::{info, warn};

const BACKOFF_BASE: Duration = Duration::from_millis(250);
const BACKOFF_MAX: Duration = Duration::from_secs(30);

/// Connects to NATS over TLS, authenticated with the device's credentials file.
///
/// The connection is established in the background and re-established
/// automatically with exponential backoff whenever it drops, so the agent
/// keeps running even if the server is not reachable yet.
pub async fn connect(
    url: &str,
    device_id: &str,
    creds_file: &Path,
    ca_file: Option<&Path>,
) -> Result<Client> {
    let mut options = ConnectOptions::with_credentials_file(creds_file)
        .await
        .with_context(|| format!("failed to read credentials {}", creds_file.display()))?
        // Never fall back to plain text, whatever the URL scheme says.
        .require_tls(true);
    if let Some(ca) = ca_file {
        options = options.add_root_certificates(ca.to_path_buf());
    }

    options
        .name(format!("flnode-{device_id}"))
        .retry_on_initial_connect()
        // The agent never consumes its own messages (e.g. terminal output).
        .no_echo()
        .reconnect_delay_callback(backoff)
        .event_callback(|event| async move {
            match event {
                Event::Connected => info!("connected to NATS"),
                Event::Disconnected => warn!("disconnected from NATS, will retry"),
                Event::ClientError(_) | Event::ServerError(_) => {
                    warn!(event = %event, "NATS error")
                }
                other => info!(event = %other, "NATS event"),
            }
        })
        .connect(url)
        .await
        .with_context(|| format!("invalid NATS connection settings for {url}"))
}

/// Delay before reconnect attempt number `attempt`:
/// 0 → immediately, then 250 ms, 500 ms, 1 s, 2 s, … capped at 30 s.
pub fn backoff(attempt: usize) -> Duration {
    if attempt == 0 {
        return Duration::ZERO;
    }
    // Cap the exponent so the multiplication can never overflow.
    let exponent = (attempt - 1).min(16) as u32;
    BACKOFF_BASE
        .saturating_mul(2_u32.pow(exponent))
        .min(BACKOFF_MAX)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn backoff_grows_exponentially_and_is_capped() {
        assert_eq!(backoff(0), Duration::ZERO);
        assert_eq!(backoff(1), Duration::from_millis(250));
        assert_eq!(backoff(2), Duration::from_millis(500));
        assert_eq!(backoff(3), Duration::from_secs(1));
        assert_eq!(backoff(8), Duration::from_secs(30));
        assert_eq!(backoff(usize::MAX), BACKOFF_MAX);
    }
}
