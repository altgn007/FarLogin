# agent — FLNode

Lightweight Rust agent that runs on the field device. It opens a single **outbound**
connection to NATS — no listening ports, no SSH server — publishes periodic heartbeats
and serves interactive terminal sessions through a pseudo-terminal (PTY).

The wire protocol is documented in [`docs/protocol.md`](../docs/protocol.md).

## Run

With Docker (two demo "devices" are defined in the root compose file):

```bash
docker compose up -d --build
```

Locally against a running NATS server (Linux/macOS):

```bash
cargo run -- --nats-url nats://127.0.0.1:4222 --device-id my-laptop
```

## Try a terminal session: `flterm`

`examples/flterm.rs` is a small CLI client that speaks the same protocol as the backend.
It works on Windows, macOS and Linux.

```bash
# Interactive shell on a demo device (Ctrl+] closes the session)
cargo run --example flterm -- --device edge-gateway-01

# Run one command and print its output; the exit code is passed through
cargo run --example flterm -- --device sensor-hub-02 --exec "uname -a"
```

## Configuration

Precedence: CLI flag > environment variable > TOML file > default.

| Flag                   | Environment variable    | TOML key                  | Default                 |
| ---------------------- | ----------------------- | ------------------------- | ----------------------- |
| `--config <path>`      | `FL_CONFIG`             | —                         | none                    |
| `--nats-url <url>`     | `FL_NATS_URL`           | `nats_url`                | `nats://127.0.0.1:4222` |
| `--device-id <id>`     | `FL_DEVICE_ID`          | `device_id`               | short hostname          |
| `--heartbeat-interval` | `FL_HEARTBEAT_INTERVAL` | `heartbeat_interval_secs` | `10`                    |
| `--shell <path>`       | `FL_SHELL`              | `shell`                   | user's login shell      |
| `--max-sessions <n>`   | `FL_MAX_SESSIONS`       | `max_sessions`            | `4`                     |

See [`flnode.example.toml`](flnode.example.toml). Log verbosity is set with `RUST_LOG`
(e.g. `RUST_LOG=flnode=debug`).

## Code tour

| File                | Responsibility                                                      |
| ------------------- | ------------------------------------------------------------------- |
| `src/main.rs`       | Wiring, graceful shutdown on Ctrl+C / SIGTERM                       |
| `src/config.rs`     | Layered configuration and validation                                |
| `src/nats.rs`       | Connection with exponential reconnect backoff                       |
| `src/heartbeat.rs`  | Periodic device status                                              |
| `src/session.rs`    | Open requests, session limit, NATS ↔ PTY pump per session           |
| `src/pty.rs`        | Shell in a PTY; blocking I/O bridged to async code with threads     |
| `src/subjects.rs`   | Subject names and token validation                                  |

## Behaviour

- **Reconnects** automatically with exponential backoff (250 ms → 30 s cap) if NATS is down
  at startup or the connection drops. Subscriptions are restored automatically.
- **Backpressure**: if output cannot be published fast enough, the PTY buffer fills and the
  shell is paused instead of the agent buffering unbounded output in memory.
- **Shuts down cleanly** on Ctrl+C or SIGTERM (`docker stop`), flushing buffered messages.

> ⚠️ Until milestone M5 (TLS, enrollment and per-device NATS permissions) anyone who can
> reach the NATS server can open a shell. Do not expose the dev setup to a network.

## Development

```bash
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test --all-targets
```

The PTY test runs on Unix only. On Windows, run the full suite in a container:

```bash
docker run --rm -v "$PWD:/src" -w /src rust:1-slim-trixie cargo test --all-targets
```
