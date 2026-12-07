# agent — FLNode

Lightweight Rust agent that runs on the field device. It opens a single **outbound**
connection to NATS — no listening ports, no SSH server — and publishes periodic heartbeats.
Terminal sessions over a PTY are added in milestone M2.

## Run

With Docker (two demo "devices" are defined in the root compose file):

```bash
docker compose up -d --build
```

Locally against a running NATS server:

```bash
cargo run -- --nats-url nats://127.0.0.1:4222 --device-id my-laptop
```

## Configuration

Precedence: CLI flag > environment variable > TOML file > default.

| Flag                   | Environment variable    | TOML key                  | Default                 |
| ---------------------- | ----------------------- | ------------------------- | ----------------------- |
| `--config <path>`      | `FL_CONFIG`             | —                         | none                    |
| `--nats-url <url>`     | `FL_NATS_URL`           | `nats_url`                | `nats://127.0.0.1:4222` |
| `--device-id <id>`     | `FL_DEVICE_ID`          | `device_id`               | short hostname          |
| `--heartbeat-interval` | `FL_HEARTBEAT_INTERVAL` | `heartbeat_interval_secs` | `10`                    |

See [`flnode.example.toml`](flnode.example.toml). Log verbosity is set with `RUST_LOG`
(e.g. `RUST_LOG=flnode=debug`).

## Heartbeat

Published on `fl.dev.<deviceId>.heartbeat` as JSON:

```json
{
  "device_id": "edge-gateway-01",
  "hostname": "edge-gateway-01",
  "os": "linux",
  "os_version": "Debian GNU/Linux 13 (trixie)",
  "arch": "x86_64",
  "uptime_secs": 821,
  "agent_version": "0.1.0",
  "sent_at_ms": 1796639054534
}
```

Watch them with the NATS CLI (no install needed):

```bash
docker run --rm -it --network farlogin_default natsio/nats-box \
  nats -s nats://nats:4222 sub "fl.dev.*.heartbeat"
```

## Behaviour

- **Reconnects** automatically with exponential backoff (250 ms → 30 s cap) if NATS is down
  at startup or the connection drops.
- **Shuts down cleanly** on Ctrl+C or SIGTERM (`docker stop`), flushing buffered messages.

## Development

```bash
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```
