//! Agent configuration.
//!
//! Values are resolved with the following precedence (highest first):
//! command-line flag > environment variable > TOML config file > built-in default.
//! `clap` handles the first two (each flag has an `env` fallback); this module
//! merges the result with the optional config file.

use std::path::{Path, PathBuf};
use std::time::Duration;

use anyhow::{Context, Result, bail};
use clap::Parser;
use serde::Deserialize;

use crate::{subjects, system};

const DEFAULT_NATS_URL: &str = "nats://127.0.0.1:4222";
const DEFAULT_HEARTBEAT_SECS: u64 = 10;
const DEFAULT_MAX_SESSIONS: usize = 4;

/// Command-line arguments. Every option can also be set via an environment variable.
#[derive(Debug, Default, Parser)]
#[command(name = "flnode", version, about = "FLNode — FarLogin device agent")]
pub struct Cli {
    /// Path to a TOML config file.
    #[arg(short, long, env = "FL_CONFIG")]
    pub config: Option<PathBuf>,

    /// NATS server URL [default: nats://127.0.0.1:4222]
    #[arg(long, env = "FL_NATS_URL")]
    pub nats_url: Option<String>,

    /// Unique device identifier [default: short hostname]
    #[arg(long, env = "FL_DEVICE_ID")]
    pub device_id: Option<String>,

    /// Seconds between heartbeats [default: 10]
    #[arg(long, env = "FL_HEARTBEAT_INTERVAL")]
    pub heartbeat_interval: Option<u64>,

    /// Shell to start for terminal sessions [default: the user's login shell]
    #[arg(long, env = "FL_SHELL")]
    pub shell: Option<String>,

    /// Maximum number of concurrent terminal sessions [default: 4]
    #[arg(long, env = "FL_MAX_SESSIONS")]
    pub max_sessions: Option<usize>,
}

/// Shape of the TOML config file. All keys are optional.
#[derive(Debug, Default, Deserialize)]
#[serde(deny_unknown_fields)]
struct FileConfig {
    nats_url: Option<String>,
    device_id: Option<String>,
    heartbeat_interval_secs: Option<u64>,
    shell: Option<String>,
    max_sessions: Option<usize>,
}

/// Fully resolved, validated configuration used by the rest of the agent.
#[derive(Debug, Clone, PartialEq)]
pub struct Config {
    pub nats_url: String,
    pub device_id: String,
    pub heartbeat_interval: Duration,
    /// `None` means the user's default login shell.
    pub shell: Option<String>,
    pub max_sessions: usize,
}

impl Config {
    pub fn load(cli: Cli) -> Result<Self> {
        let file = match &cli.config {
            Some(path) => read_file(path)?,
            None => FileConfig::default(),
        };
        Self::merge(cli, file)
    }

    fn merge(cli: Cli, file: FileConfig) -> Result<Self> {
        let nats_url = cli
            .nats_url
            .or(file.nats_url)
            .unwrap_or_else(|| DEFAULT_NATS_URL.to_owned());

        let device_id = cli
            .device_id
            .or(file.device_id)
            .unwrap_or_else(system::short_hostname);
        validate_device_id(&device_id)?;

        let heartbeat_secs = cli
            .heartbeat_interval
            .or(file.heartbeat_interval_secs)
            .unwrap_or(DEFAULT_HEARTBEAT_SECS);
        if heartbeat_secs == 0 {
            bail!("heartbeat interval must be at least 1 second");
        }

        let max_sessions = cli
            .max_sessions
            .or(file.max_sessions)
            .unwrap_or(DEFAULT_MAX_SESSIONS);
        if max_sessions == 0 {
            bail!("max_sessions must be at least 1");
        }

        Ok(Self {
            nats_url,
            device_id,
            heartbeat_interval: Duration::from_secs(heartbeat_secs),
            shell: cli.shell.or(file.shell),
            max_sessions,
        })
    }
}

fn read_file(path: &Path) -> Result<FileConfig> {
    let text = std::fs::read_to_string(path)
        .with_context(|| format!("failed to read config file {}", path.display()))?;
    parse_file(&text).with_context(|| format!("failed to parse config file {}", path.display()))
}

fn parse_file(text: &str) -> Result<FileConfig> {
    Ok(toml::from_str(text)?)
}

/// The device ID becomes a single token of a NATS subject (`fl.dev.<id>.heartbeat`),
/// so it must not contain `.` (token separator), `*` / `>` (wildcards) or whitespace.
fn validate_device_id(id: &str) -> Result<()> {
    if !subjects::is_valid_token(id) {
        bail!("invalid device id {id:?}: use 1-64 characters from [A-Za-z0-9_-]");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cli_overrides_file_and_file_overrides_defaults() {
        let cli = Cli {
            nats_url: Some("nats://cli:4222".into()),
            ..Cli::default()
        };
        let file = parse_file(
            r#"
            nats_url = "nats://file:4222"
            device_id = "from-file"
            "#,
        )
        .unwrap();

        let config = Config::merge(cli, file).unwrap();

        assert_eq!(config.nats_url, "nats://cli:4222");
        assert_eq!(config.device_id, "from-file");
        assert_eq!(
            config.heartbeat_interval,
            Duration::from_secs(DEFAULT_HEARTBEAT_SECS)
        );
    }

    #[test]
    fn rejects_device_ids_that_break_nats_subjects() {
        for bad in ["", "a.b", "dev*", "dev>", "has space", &"x".repeat(65)] {
            assert!(
                validate_device_id(bad).is_err(),
                "{bad:?} should be rejected"
            );
        }
        assert!(validate_device_id("edge-gateway_01").is_ok());
    }

    #[test]
    fn rejects_zero_heartbeat_interval() {
        let cli = Cli {
            device_id: Some("dev".into()),
            heartbeat_interval: Some(0),
            ..Cli::default()
        };
        assert!(Config::merge(cli, FileConfig::default()).is_err());
    }

    #[test]
    fn rejects_unknown_config_keys() {
        assert!(parse_file("nats_ulr = \"typo\"").is_err());
    }
}
