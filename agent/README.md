# agent — FLNode

Lightweight Rust agent that runs on the field device. It opens a single **outbound**
TLS connection to NATS — no listening ports, no SSH server — publishes periodic heartbeats
and serves interactive terminal sessions through a pseudo-terminal (PTY).

On first start it **enrolls**: it generates its own NATS key pair, sends the public key
with a one-time token to the backend over HTTPS, and saves the returned credentials
(`.creds`, mode `0600`). Later starts reuse them. The private key never leaves the device.

The wire protocol is documented in [`docs/protocol.md`](../docs/protocol.md).

## Run

With Docker (two demo "devices" are defined in the root compose file):

```bash
docker compose up -d --build
```

Locally (Linux/macOS) against the compose stack: create a token in the web UI
(**+ Add device**), copy the CA certificate, then:

```bash
docker compose cp setup:/secrets/public/ca.pem ./ca.pem   # from the repository root
cargo run -- --device-id my-laptop --nats-url tls://localhost:4222 \
  --enroll-url https://localhost:8443 --enroll-token flt_… \
  --ca-file ../ca.pem --creds-file ./flnode.creds
```

## Try a terminal session: `flterm`

`examples/flterm.rs` is a small CLI client that speaks the same protocol as the backend.
It works on Windows, macOS and Linux. Opening sessions is reserved for the backend's NATS
user, so it uses the backend's credentials:

```bash
docker compose cp setup:/secrets/server ../server/.secrets   # once, from the repository root

# Interactive shell on a demo device (Ctrl+] closes the session)
cargo run --example flterm -- --creds ../server/.secrets/backend.creds \
  --ca ../server/.secrets/ca.pem --device edge-gateway-01

# Run one command and print its output; the exit code is passed through
cargo run --example flterm -- --creds ../server/.secrets/backend.creds \
  --ca ../server/.secrets/ca.pem --device sensor-hub-02 --exec "uname -a"
```

## Configuration

Precedence: CLI flag > environment variable > TOML file > default.

| Flag                   | Environment variable    | TOML key                  | Default                 |
| ---------------------- | ----------------------- | ------------------------- | ----------------------- |
| `--config <path>`      | `FL_CONFIG`             | —                         | none                    |
| `--nats-url <url>`     | `FL_NATS_URL`           | `nats_url`                | `tls://127.0.0.1:4222`  |
| `--device-id <id>`     | `FL_DEVICE_ID`          | `device_id`               | short hostname          |
| `--heartbeat-interval` | `FL_HEARTBEAT_INTERVAL` | `heartbeat_interval_secs` | `10`                    |
| `--shell <path>`       | `FL_SHELL`              | `shell`                   | user's login shell      |
| `--max-sessions <n>`   | `FL_MAX_SESSIONS`       | `max_sessions`            | `4`                     |
| `--creds-file <path>`  | `FL_CREDS_FILE`         | `creds_file`              | `/var/lib/flnode/flnode.creds` |
| `--ca-file <path>`     | `FL_CA_FILE`            | `ca_file`                 | public web PKI roots    |
| `--enroll-url <url>`   | `FL_ENROLL_URL`         | `enroll_url`              | none                    |
| `--enroll-token <tok>` | `FL_ENROLL_TOKEN`       | `enroll_token`            | none                    |

The enrollment settings are only needed while no credentials file exists.

See [`flnode.example.toml`](flnode.example.toml). Log verbosity is set with `RUST_LOG`
(e.g. `RUST_LOG=flnode=debug`).

## Code tour

| File                | Responsibility                                                      |
| ------------------- | ------------------------------------------------------------------- |
| `src/main.rs`       | Wiring, graceful shutdown on Ctrl+C / SIGTERM                       |
| `src/config.rs`     | Layered configuration and validation                                |
| `src/enroll.rs`     | One-time enrollment over HTTPS, `.creds` file written atomically    |
| `src/nats.rs`       | TLS + credentials connection, exponential reconnect backoff         |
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
- **Enrollment** retries with backoff while the backend is unreachable, but stops on a
  rejected token (`401`) instead of hammering the server.
- **Least privilege**: its NATS credentials only allow its own `fl.dev.<id>.…` subjects
  ([security model](../docs/security.md)).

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
