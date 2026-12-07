//! A shell running inside a pseudo-terminal (PTY).
//!
//! `portable-pty` exposes blocking `Read`/`Write` handles, so they are driven by
//! two plain OS threads and bridged to async code with channels:
//!
//! ```text
//!   write() ──std mpsc──► [writer thread] ──► PTY master ──► shell
//!   output  ◄──tokio mpsc── [reader thread] ◄── PTY master ◄── shell
//! ```

use std::io::{Read, Write};
use std::sync::mpsc as std_mpsc;

use anyhow::{Context, Result};
use bytes::Bytes;
use portable_pty::{ChildKiller, CommandBuilder, MasterPty, PtySize, native_pty_system};
use tokio::sync::{mpsc, oneshot};
use tracing::debug;

/// Output chunks waiting to be published. When the channel is full the reader
/// thread blocks, the kernel PTY buffer fills up and the shell is paused:
/// natural backpressure instead of unbounded memory growth.
const OUTPUT_CHANNEL_CAPACITY: usize = 64;
const READ_BUFFER_SIZE: usize = 8 * 1024;

pub struct PtyProcess {
    master: Box<dyn MasterPty + Send>,
    killer: Box<dyn ChildKiller + Send + Sync>,
    input: std_mpsc::Sender<Bytes>,
    /// Chunks of terminal output. Closed once the shell and all its children
    /// have closed the terminal.
    pub output: mpsc::Receiver<Bytes>,
    /// Resolves with the shell's exit code.
    pub exited: oneshot::Receiver<u32>,
}

impl PtyProcess {
    /// Starts `shell` (or the user's login shell if `None`) in a new PTY.
    pub fn spawn(shell: Option<&str>, cols: u16, rows: u16) -> Result<Self> {
        let pair = native_pty_system()
            .openpty(pty_size(cols, rows))
            .context("failed to open PTY")?;

        let mut cmd = match shell {
            Some(shell) => CommandBuilder::new(shell),
            None => CommandBuilder::new_default_prog(),
        };
        cmd.env("TERM", "xterm-256color");

        let mut child = pair
            .slave
            .spawn_command(cmd)
            .context("failed to start shell")?;
        // Close our copy of the slave side; otherwise the reader would never
        // see end-of-file after the shell exits.
        drop(pair.slave);

        let killer = child.clone_killer();
        let reader = pair.master.try_clone_reader()?;
        let writer = pair.master.take_writer()?;

        let (output_tx, output) = mpsc::channel(OUTPUT_CHANNEL_CAPACITY);
        std::thread::spawn(move || read_loop(reader, output_tx));

        let (input, input_rx) = std_mpsc::channel();
        std::thread::spawn(move || write_loop(writer, input_rx));

        let (exit_tx, exited) = oneshot::channel();
        std::thread::spawn(move || {
            let code = child.wait().map(|status| status.exit_code()).unwrap_or(1);
            let _ = exit_tx.send(code);
        });

        Ok(Self {
            master: pair.master,
            killer,
            input,
            output,
            exited,
        })
    }

    /// Queues keyboard input for the shell.
    pub fn write(&self, data: Bytes) {
        // Fails only if the writer thread has stopped, i.e. the shell is gone.
        let _ = self.input.send(data);
    }

    pub fn resize(&self, cols: u16, rows: u16) -> Result<()> {
        self.master
            .resize(pty_size(cols, rows))
            .context("failed to resize PTY")
    }

    /// Terminates the shell. `exited` resolves shortly afterwards.
    pub fn kill(&mut self) {
        if let Err(err) = self.killer.kill() {
            debug!(%err, "kill failed (shell probably already exited)");
        }
    }
}

fn pty_size(cols: u16, rows: u16) -> PtySize {
    PtySize {
        rows,
        cols,
        pixel_width: 0,
        pixel_height: 0,
    }
}

fn read_loop(mut reader: Box<dyn Read + Send>, output: mpsc::Sender<Bytes>) {
    let mut buf = [0u8; READ_BUFFER_SIZE];
    loop {
        match reader.read(&mut buf) {
            // EOF, or EIO on Linux once the slave side is closed.
            Ok(0) | Err(_) => break,
            Ok(n) => {
                if output
                    .blocking_send(Bytes::copy_from_slice(&buf[..n]))
                    .is_err()
                {
                    break; // session is gone
                }
            }
        }
    }
}

fn write_loop(mut writer: Box<dyn Write + Send>, input: std_mpsc::Receiver<Bytes>) {
    while let Ok(data) = input.recv() {
        if writer
            .write_all(&data)
            .and_then(|()| writer.flush())
            .is_err()
        {
            break;
        }
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::time::Duration;

    #[tokio::test]
    async fn runs_a_command_and_reports_exit_code() {
        let mut pty = PtyProcess::spawn(Some("/bin/sh"), 80, 24).unwrap();
        // `$((40 + 2))` is expanded by the shell, so "answer-42" can only come
        // from the shell's output, not from the terminal echoing our input.
        pty.write(Bytes::from_static(b"echo answer-$((40 + 2)); exit 3\n"));

        let mut output = Vec::new();
        let collect = async {
            while let Some(chunk) = pty.output.recv().await {
                output.extend_from_slice(&chunk);
            }
        };
        tokio::time::timeout(Duration::from_secs(5), collect)
            .await
            .unwrap();

        assert!(String::from_utf8_lossy(&output).contains("answer-42"));
        assert_eq!(pty.exited.await.unwrap(), 3);
    }
}
