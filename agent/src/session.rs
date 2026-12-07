//! Terminal sessions: answers open requests and runs one PTY per session.
//!
//! Flow for one session (see `docs/protocol.md`):
//! 1. The server sends `{session_id, cols, rows}` to `fl.dev.<id>.sess.open` (request/reply).
//! 2. The agent starts a shell in a PTY, subscribes to the session's control
//!    subjects and only then replies `{"ok": true}`, so no early input is lost.
//! 3. Output is published on `.out`; `.in`, `.resize` and `.close` are applied to the PTY.
//! 4. When the shell exits the agent publishes `{"code": n}` on `.exit`.

use std::collections::HashSet;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use anyhow::{Context, Result, bail};
use async_nats::{Client, Message, Subscriber};
use futures::StreamExt;
use serde::{Deserialize, Serialize};
use tracing::{info, warn};

use crate::pty::PtyProcess;
use crate::subjects;

const MAX_TERMINAL_DIMENSION: u16 = 1000;
/// How long to keep forwarding buffered output after the shell has exited.
const OUTPUT_DRAIN_TIMEOUT: Duration = Duration::from_millis(500);

#[derive(Debug, Deserialize)]
struct OpenRequest {
    session_id: String,
    #[serde(default = "default_cols")]
    cols: u16,
    #[serde(default = "default_rows")]
    rows: u16,
}

fn default_cols() -> u16 {
    80
}

fn default_rows() -> u16 {
    24
}

#[derive(Debug, Serialize)]
struct OpenReply {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

#[derive(Debug, Deserialize)]
struct ResizeRequest {
    cols: u16,
    rows: u16,
}

#[derive(Debug, Serialize)]
struct ExitEvent {
    code: u32,
}

pub struct SessionManager {
    client: Client,
    device_id: String,
    shell: Option<String>,
    active: ActiveSessions,
}

impl SessionManager {
    pub fn new(
        client: Client,
        device_id: String,
        shell: Option<String>,
        max_sessions: usize,
    ) -> Self {
        Self {
            client,
            device_id,
            shell,
            active: ActiveSessions::new(max_sessions),
        }
    }

    /// Serves open requests until the NATS connection is closed for good.
    pub async fn run(self) -> Result<()> {
        let mut requests = self
            .client
            .subscribe(subjects::session_open(&self.device_id))
            .await
            .context("failed to subscribe to session open requests")?;

        while let Some(request) = requests.next().await {
            let reply = match self.open(&request.payload).await {
                Ok(()) => OpenReply {
                    ok: true,
                    error: None,
                },
                Err(err) => {
                    warn!(error = %format!("{err:#}"), "rejected session open request");
                    OpenReply {
                        ok: false,
                        error: Some(format!("{err:#}")),
                    }
                }
            };

            if let Some(reply_to) = request.reply {
                let payload = serde_json::to_vec(&reply)?;
                if let Err(err) = self.client.publish(reply_to, payload.into()).await {
                    warn!(%err, "failed to send open reply");
                }
            }
        }
        Ok(())
    }

    async fn open(&self, payload: &[u8]) -> Result<()> {
        let request: OpenRequest =
            serde_json::from_slice(payload).context("malformed open request")?;
        if !subjects::is_valid_token(&request.session_id) {
            bail!("invalid session id {:?}", request.session_id);
        }
        validate_size(request.cols, request.rows)?;

        let slot = self.active.reserve(&request.session_id)?;
        let prefix = subjects::session_prefix(&self.device_id, &request.session_id);

        // One wildcard subscription for `.in`, `.resize` and `.close` keeps them in
        // the order the server sent them (e.g. typed input before a close).
        // Our own `.out`/`.exit` also match the wildcard, but the connection is
        // opened with `no_echo`, so the server never sends them back to us.
        let control = self.client.subscribe(format!("{prefix}.*")).await?;

        let pty = PtyProcess::spawn(self.shell.as_deref(), request.cols, request.rows)?;
        info!(session_id = %request.session_id, cols = request.cols, rows = request.rows, "session opened");

        tokio::spawn(run_session(
            self.client.clone(),
            request.session_id,
            prefix,
            pty,
            control,
            slot,
        ));
        Ok(())
    }
}

/// Pumps data between NATS and one PTY until the shell exits.
async fn run_session(
    client: Client,
    session_id: String,
    prefix: String,
    mut pty: PtyProcess,
    mut control: Subscriber,
    _slot: SessionSlot, // released when this task ends
) {
    let out_subject = format!("{prefix}.out");

    let code = loop {
        tokio::select! {
            Some(chunk) = pty.output.recv() => {
                if let Err(err) = client.publish(out_subject.clone(), chunk).await {
                    warn!(%session_id, %err, "failed to publish output");
                }
            }
            Some(message) = control.next() => handle_control(&mut pty, &message),
            code = &mut pty.exited => break code.unwrap_or(1),
        }
    };

    // The shell may have written its last bytes just before exiting.
    let drain = async {
        while let Some(chunk) = pty.output.recv().await {
            let _ = client.publish(out_subject.clone(), chunk).await;
        }
    };
    let _ = tokio::time::timeout(OUTPUT_DRAIN_TIMEOUT, drain).await;

    if let Ok(payload) = serde_json::to_vec(&ExitEvent { code }) {
        let _ = client
            .publish(format!("{prefix}.exit"), payload.into())
            .await;
    }
    let _ = control.unsubscribe().await;
    info!(%session_id, code, "session closed");
}

fn handle_control(pty: &mut PtyProcess, message: &Message) {
    let action = message.subject.as_str().rsplit('.').next();
    match action {
        Some("in") => pty.write(message.payload.clone()),
        Some("resize") => match serde_json::from_slice::<ResizeRequest>(&message.payload) {
            Ok(size) if validate_size(size.cols, size.rows).is_ok() => {
                if let Err(err) = pty.resize(size.cols, size.rows) {
                    warn!(%err, "resize failed");
                }
            }
            _ => warn!("ignoring invalid resize request"),
        },
        Some("close") => pty.kill(),
        _ => {}
    }
}

fn validate_size(cols: u16, rows: u16) -> Result<()> {
    let range = 1..=MAX_TERMINAL_DIMENSION;
    if !range.contains(&cols) || !range.contains(&rows) {
        bail!("invalid terminal size {cols}x{rows}");
    }
    Ok(())
}

/// Set of running session IDs, shared between the manager and session tasks.
#[derive(Clone)]
struct ActiveSessions {
    ids: Arc<Mutex<HashSet<String>>>,
    max: usize,
}

impl ActiveSessions {
    fn new(max: usize) -> Self {
        Self {
            ids: Arc::default(),
            max,
        }
    }

    /// Claims a place for `id`, enforcing uniqueness and the session limit.
    fn reserve(&self, id: &str) -> Result<SessionSlot> {
        let mut ids = self.ids.lock().expect("session set lock poisoned");
        if ids.contains(id) {
            bail!("session {id} already exists");
        }
        if ids.len() >= self.max {
            bail!("too many concurrent sessions (max {})", self.max);
        }
        ids.insert(id.to_owned());
        Ok(SessionSlot {
            id: id.to_owned(),
            sessions: self.clone(),
        })
    }
}

/// A claimed place in [`ActiveSessions`]. Dropping it frees the place, so a
/// session is always released, whether it ends normally or setup fails halfway.
struct SessionSlot {
    id: String,
    sessions: ActiveSessions,
}

impl Drop for SessionSlot {
    fn drop(&mut self) {
        if let Ok(mut ids) = self.sessions.ids.lock() {
            ids.remove(&self.id);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn open_request_uses_default_size() {
        let request: OpenRequest = serde_json::from_str(r#"{"session_id":"s1"}"#).unwrap();
        assert_eq!((request.cols, request.rows), (80, 24));
    }

    #[test]
    fn open_reply_omits_error_on_success() {
        let reply = OpenReply {
            ok: true,
            error: None,
        };
        assert_eq!(serde_json::to_string(&reply).unwrap(), r#"{"ok":true}"#);
    }

    #[test]
    fn validates_terminal_size() {
        assert!(validate_size(80, 24).is_ok());
        assert!(validate_size(0, 24).is_err());
        assert!(validate_size(80, MAX_TERMINAL_DIMENSION + 1).is_err());
    }

    #[test]
    fn enforces_session_limit_and_releases_slots() {
        let active = ActiveSessions::new(2);
        let a = active.reserve("a").unwrap();
        let _b = active.reserve("b").unwrap();

        assert!(active.reserve("c").is_err(), "limit reached");
        drop(a);
        assert!(active.reserve("c").is_ok(), "slot freed on drop");
    }

    #[test]
    fn rejects_duplicate_session_ids() {
        let active = ActiveSessions::new(4);
        let _a = active.reserve("a").unwrap();
        assert!(active.reserve("a").is_err());
    }
}
