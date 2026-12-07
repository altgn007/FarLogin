//! One-time enrollment: trade an enrollment token for NATS credentials.
//!
//! The agent creates its own NATS user key pair and sends only the public key
//! to the backend, together with the one-time token. The backend answers with
//! a user JWT bound to that public key and scoped to this device's subjects.
//! The private key (seed) never leaves the device.

use std::fs;
use std::io::Write;
use std::path::Path;
use std::time::Duration;

use anyhow::{Context, Result, bail};
use serde::{Deserialize, Serialize};
use tracing::{info, warn};

use crate::config::Config;
use crate::nats::backoff;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct EnrollRequest<'a> {
    token: &'a str,
    device_id: &'a str,
    public_key: &'a str,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct EnrollResponse {
    device_id: String,
    jwt: String,
}

/// Why an attempt failed: retrying only helps with the transient kind.
enum Failure {
    /// The server rejected the request (bad, used or expired token).
    Rejected(anyhow::Error),
    /// Network trouble or a server error: try again later.
    Transient(anyhow::Error),
}

/// Makes sure a credentials file exists, enrolling first if needed.
///
/// Enrollment is retried with backoff while the backend is unreachable, but a
/// rejected token stops the agent: retrying would only fill the audit log.
pub async fn ensure_credentials(config: &Config) -> Result<()> {
    if config.creds_file.exists() {
        return Ok(());
    }
    let (Some(url), Some(token)) = (&config.enroll_url, &config.enroll_token) else {
        bail!(
            "no credentials at {} and no enrollment token: set FL_ENROLL_URL and FL_ENROLL_TOKEN",
            config.creds_file.display()
        );
    };

    let key_pair = nkeys::KeyPair::new_user();
    info!(enroll_url = %url, public_key = %key_pair.public_key(), "enrolling device");

    let mut attempt = 0;
    let jwt = loop {
        let request = (url.clone(), token.clone(), config.device_id.clone());
        let ca_file = config.ca_file.clone();
        let public_key = key_pair.public_key();
        // ureq is a blocking client; keep it off the async worker threads.
        let result = tokio::task::spawn_blocking(move || {
            let (url, token, device_id) = request;
            post_enrollment(&url, &token, &device_id, &public_key, ca_file.as_deref())
        })
        .await?;

        match result {
            Ok(jwt) => break jwt,
            Err(Failure::Rejected(err)) => return Err(err.context("enrollment rejected")),
            Err(Failure::Transient(err)) => {
                attempt += 1;
                let delay = backoff(attempt).max(Duration::from_secs(1));
                warn!(error = %format!("{err:#}"), retry_in = ?delay, "enrollment failed");
                tokio::time::sleep(delay).await;
            }
        }
    };

    let seed = key_pair.seed().context("failed to export the device key")?;
    write_creds(&config.creds_file, &format_creds(&jwt, &seed))?;
    info!(creds_file = %config.creds_file.display(), "device enrolled, credentials saved");
    Ok(())
}

fn post_enrollment(
    url: &str,
    token: &str,
    device_id: &str,
    public_key: &str,
    ca_file: Option<&Path>,
) -> Result<String, Failure> {
    let agent = http_agent(ca_file).map_err(Failure::Rejected)?;
    let endpoint = format!("{}/api/enroll", url.trim_end_matches('/'));
    let body = EnrollRequest {
        token,
        device_id,
        public_key,
    };

    let response = agent
        .post(&endpoint)
        .send_json(&body)
        .map_err(|err| match err {
            // 4xx (except 429): the request itself is wrong, it will not get better.
            ureq::Error::StatusCode(code) if (400..500).contains(&code) && code != 429 => {
                Failure::Rejected(anyhow::anyhow!("server answered HTTP {code}"))
            }
            other => {
                Failure::Transient(anyhow::Error::new(other).context(format!("POST {endpoint}")))
            }
        })?;

    let parsed: EnrollResponse = response
        .into_body()
        .read_json()
        .map_err(|err| Failure::Transient(anyhow::Error::new(err).context("invalid response")))?;
    if parsed.device_id != device_id {
        return Err(Failure::Rejected(anyhow::anyhow!(
            "server issued credentials for {:?}",
            parsed.device_id
        )));
    }
    Ok(parsed.jwt)
}

/// An HTTPS client that trusts `ca_file` if given, otherwise the public web PKI.
fn http_agent(ca_file: Option<&Path>) -> Result<ureq::Agent> {
    let mut tls = ureq::tls::TlsConfig::builder();
    if let Some(path) = ca_file {
        let pem = fs::read(path).with_context(|| format!("failed to read {}", path.display()))?;
        let cert = ureq::tls::Certificate::from_pem(&pem)
            .with_context(|| format!("no certificate in {}", path.display()))?;
        tls = tls.root_certs(ureq::tls::RootCerts::new_with_certs(&[cert]));
    }
    let config = ureq::Agent::config_builder()
        .tls_config(tls.build())
        .timeout_global(Some(Duration::from_secs(15)))
        .build();
    Ok(config.into())
}

/// The standard NATS `.creds` format, as written by `nsc generate creds`.
fn format_creds(jwt: &str, seed: &str) -> String {
    format!(
        "-----BEGIN NATS USER JWT-----\n{jwt}\n------END NATS USER JWT------\n\n\
         ************************* IMPORTANT *************************\n\
         NKEY Seed printed below can be used to sign and prove identity.\n\
         NKEYs are sensitive and should be treated as secrets.\n\n\
         -----BEGIN USER NKEY SEED-----\n{seed}\n------END USER NKEY SEED------\n"
    )
}

/// Writes the file atomically (temp file + rename), readable only by its owner.
fn write_creds(path: &Path, contents: &str) -> Result<()> {
    if let Some(dir) = path.parent().filter(|dir| !dir.as_os_str().is_empty()) {
        fs::create_dir_all(dir).with_context(|| format!("failed to create {}", dir.display()))?;
    }
    let tmp = path.with_extension("creds.tmp");
    let mut options = fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);

    let mut file = options
        .open(&tmp)
        .with_context(|| format!("failed to create {}", tmp.display()))?;
    file.write_all(contents.as_bytes())?;
    file.sync_all()?;
    fs::rename(&tmp, path).with_context(|| format!("failed to write {}", path.display()))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn creds_file_is_understood_by_the_nats_client() {
        let key_pair = nkeys::KeyPair::new_user();
        let creds = format_creds("eyJhbGciOiJlZDI1NTE5In0.e30.sig", &key_pair.seed().unwrap());
        assert!(async_nats::ConnectOptions::with_credentials(&creds).is_ok());
    }

    #[test]
    fn writes_creds_atomically_with_private_permissions() {
        let dir = std::env::temp_dir().join(format!("flnode-test-{}", std::process::id()));
        let path = dir.join("nested").join("flnode.creds");
        write_creds(&path, "secret").unwrap();

        assert_eq!(fs::read_to_string(&path).unwrap(), "secret");
        assert!(!path.with_extension("creds.tmp").exists());
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = fs::metadata(&path).unwrap().permissions().mode();
            assert_eq!(mode & 0o777, 0o600);
        }
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn missing_ca_file_is_an_error() {
        assert!(http_agent(Some(Path::new("does-not-exist.pem"))).is_err());
    }
}
