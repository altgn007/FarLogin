//! `flterm` — a tiny NATS terminal client for testing FLNode without the web UI.
//!
//! NATS requires TLS and credentials. With docker compose running, copy the
//! backend's secrets once (see server/.env.example), then:
//!
//! Interactive shell on a device (press Ctrl+] to close the session):
//!     cargo run --example flterm -- --creds ../server/.secrets/backend.creds //!         --ca ../server/.secrets/ca.pem --device edge-gateway-01
//!
//! Run a single command and print its output:
//!     cargo run --example flterm -- ... --device edge-gateway-01 --exec "uname -a"
//!
//! It speaks the same protocol the backend will use (see `docs/protocol.md`).

use std::io::Write;
use std::path::PathBuf;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use anyhow::{Context, Result, bail};
use async_nats::Client;
use clap::Parser;
use crossterm::event::{Event, EventStream, KeyCode, KeyEvent, KeyEventKind, KeyModifiers};
use crossterm::terminal;
use futures::StreamExt;
use serde_json::json;

#[derive(Parser)]
#[command(about = "Open a terminal session on an FLNode device over NATS")]
struct Args {
    /// NATS server URL.
    #[arg(long, env = "FL_NATS_URL", default_value = "tls://127.0.0.1:4222")]
    nats_url: String,

    /// NATS credentials file (e.g. the backend's backend.creds).
    #[arg(long, env = "FL_CREDS_FILE")]
    creds: PathBuf,

    /// CA certificate of the NATS server.
    #[arg(long, env = "FL_CA_FILE")]
    ca: Option<PathBuf>,

    /// Target device ID.
    #[arg(long)]
    device: String,

    /// Run this command non-interactively, print the output and exit.
    #[arg(long)]
    exec: Option<String>,
}

#[tokio::main]
async fn main() -> Result<()> {
    let args = Args::parse();
    #[allow(deprecated)] // see main.rs
    let _ = rustls::crypto::ring::default_provider().install_default();
    let mut options = async_nats::ConnectOptions::with_credentials_file(&args.creds)
        .await
        .with_context(|| format!("cannot read {}", args.creds.display()))?
        .require_tls(true);
    if let Some(ca) = &args.ca {
        options = options.add_root_certificates(ca.clone());
    }
    let client = options
        .connect(&args.nats_url)
        .await
        .with_context(|| format!("cannot connect to {}", args.nats_url))?;

    let session_id = format!("cli-{:x}", unix_nanos());
    let prefix = format!("fl.dev.{}.sess.{session_id}", args.device);

    // Subscribe before opening the session so the first bytes (the prompt) aren't missed.
    let mut output = client.subscribe(format!("{prefix}.out")).await?;
    let mut exit = client.subscribe(format!("{prefix}.exit")).await?;

    let (cols, rows) = match args.exec {
        Some(_) => (200, 50),
        None => terminal::size().unwrap_or((80, 24)),
    };
    open_session(&client, &args.device, &session_id, cols, rows).await?;

    let code = match &args.exec {
        Some(command) => {
            // `exit` makes the shell quit after the command, which ends the session.
            let input = format!("{command}\nexit\n");
            client.publish(format!("{prefix}.in"), input.into()).await?;
            pump_output(&mut output, &mut exit).await?
        }
        None => {
            eprintln!(
                "[flterm] connected to {} — press Ctrl+] to close\r",
                args.device
            );
            let _raw = RawMode::enable()?;
            tokio::spawn(forward_keyboard(client.clone(), prefix.clone()));
            pump_output(&mut output, &mut exit).await?
        }
    };

    eprintln!("\r\n[flterm] session closed (exit code {code})");
    client.flush().await?;
    std::process::exit(code as i32);
}

async fn open_session(
    client: &Client,
    device: &str,
    session_id: &str,
    cols: u16,
    rows: u16,
) -> Result<()> {
    let request = json!({ "session_id": session_id, "cols": cols, "rows": rows });
    let reply = tokio::time::timeout(
        Duration::from_secs(5),
        client.request(
            format!("fl.dev.{device}.sess.open"),
            request.to_string().into(),
        ),
    )
    .await
    .context("timed out waiting for the device")?
    .with_context(|| format!("device {device:?} did not answer (is it online?)"))?;

    let reply: serde_json::Value = serde_json::from_slice(&reply.payload)?;
    if reply["ok"] != true {
        bail!("device refused the session: {}", reply["error"]);
    }
    Ok(())
}

/// Copies session output to stdout until the device reports that the shell exited.
async fn pump_output(
    output: &mut async_nats::Subscriber,
    exit: &mut async_nats::Subscriber,
) -> Result<u32> {
    let mut stdout = std::io::stdout();
    loop {
        tokio::select! {
            Some(message) = output.next() => {
                stdout.write_all(&message.payload)?;
                stdout.flush()?;
            }
            Some(message) = exit.next() => {
                let event: serde_json::Value = serde_json::from_slice(&message.payload)?;
                return Ok(event["code"].as_u64().unwrap_or(1) as u32);
            }
        }
    }
}

/// Sends key presses and terminal resizes to the session.
async fn forward_keyboard(client: Client, prefix: String) -> Result<()> {
    let mut events = EventStream::new();
    while let Some(event) = events.next().await {
        match event? {
            Event::Key(key) if key.kind != KeyEventKind::Release => {
                if key.code == KeyCode::Char(']') && key.modifiers.contains(KeyModifiers::CONTROL) {
                    client.publish(format!("{prefix}.close"), "".into()).await?;
                } else if let Some(bytes) = key_to_bytes(key) {
                    client.publish(format!("{prefix}.in"), bytes.into()).await?;
                }
            }
            Event::Resize(cols, rows) => {
                let size = json!({ "cols": cols, "rows": rows }).to_string();
                client
                    .publish(format!("{prefix}.resize"), size.into())
                    .await?;
            }
            _ => {}
        }
    }
    Ok(())
}

/// Translates a key press into the bytes a VT100/xterm terminal would send.
fn key_to_bytes(key: KeyEvent) -> Option<Vec<u8>> {
    let ctrl = key.modifiers.contains(KeyModifiers::CONTROL);
    let alt = key.modifiers.contains(KeyModifiers::ALT);

    let bytes = match key.code {
        // Ctrl+A..Z → 0x01..0x1A (e.g. Ctrl+C = 0x03, which the PTY turns into SIGINT).
        KeyCode::Char(c) if ctrl && c.is_ascii_alphabetic() => {
            vec![c.to_ascii_lowercase() as u8 - b'a' + 1]
        }
        KeyCode::Char(c) => {
            let mut buf = [0u8; 4];
            let mut bytes = c.encode_utf8(&mut buf).as_bytes().to_vec();
            if alt {
                bytes.insert(0, 0x1b);
            }
            bytes
        }
        KeyCode::Enter => vec![b'\r'],
        KeyCode::Tab => vec![b'\t'],
        KeyCode::BackTab => b"\x1b[Z".to_vec(),
        KeyCode::Backspace => vec![0x7f],
        KeyCode::Esc => vec![0x1b],
        KeyCode::Up => b"\x1b[A".to_vec(),
        KeyCode::Down => b"\x1b[B".to_vec(),
        KeyCode::Right => b"\x1b[C".to_vec(),
        KeyCode::Left => b"\x1b[D".to_vec(),
        KeyCode::Home => b"\x1b[H".to_vec(),
        KeyCode::End => b"\x1b[F".to_vec(),
        KeyCode::Insert => b"\x1b[2~".to_vec(),
        KeyCode::Delete => b"\x1b[3~".to_vec(),
        KeyCode::PageUp => b"\x1b[5~".to_vec(),
        KeyCode::PageDown => b"\x1b[6~".to_vec(),
        KeyCode::F(n @ 1..=4) => vec![0x1b, b'O', b'P' + (n - 1)],
        _ => return None,
    };
    Some(bytes)
}

/// Puts the local terminal into raw mode (keys are delivered one by one, no
/// local echo, Ctrl+C is not handled locally) and restores it when dropped.
struct RawMode;

impl RawMode {
    fn enable() -> Result<Self> {
        terminal::enable_raw_mode()?;
        Ok(Self)
    }
}

impl Drop for RawMode {
    fn drop(&mut self) {
        let _ = terminal::disable_raw_mode();
    }
}

fn unix_nanos() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn key(code: KeyCode, modifiers: KeyModifiers) -> KeyEvent {
        KeyEvent::new(code, modifiers)
    }

    #[test]
    fn maps_keys_to_terminal_bytes() {
        let none = KeyModifiers::NONE;
        assert_eq!(
            key_to_bytes(key(KeyCode::Char('a'), none)),
            Some(b"a".to_vec())
        );
        assert_eq!(
            key_to_bytes(key(KeyCode::Char('c'), KeyModifiers::CONTROL)),
            Some(vec![0x03])
        );
        assert_eq!(
            key_to_bytes(key(KeyCode::Char('ç'), none)),
            Some("ç".as_bytes().to_vec())
        );
        assert_eq!(
            key_to_bytes(key(KeyCode::Enter, none)),
            Some(b"\r".to_vec())
        );
        assert_eq!(
            key_to_bytes(key(KeyCode::Up, none)),
            Some(b"\x1b[A".to_vec())
        );
        assert_eq!(
            key_to_bytes(key(KeyCode::F(1), none)),
            Some(b"\x1bOP".to_vec())
        );
        assert_eq!(key_to_bytes(key(KeyCode::F(12), none)), None);
    }
}
