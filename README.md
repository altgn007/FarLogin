# FarLogin

Browser-based remote terminal access to IoT and field devices behind NAT/CGNAT — no open ports, no VPN, no SSH server.

> 🚧 Work in progress. Full documentation, architecture diagram and demo will be added as the prototype matures.

## Repository layout

| Path      | Component                                   |
| --------- | ------------------------------------------- |
| `agent/`  | **FLNode** — lightweight device agent (Rust) |
| `server/` | Backend API and WebSocket ↔ NATS bridge (NestJS) |
| `web/`    | Web UI with an in-browser terminal (React + xterm.js) |
| `deploy/` | Docker Compose, NATS configuration, dev TLS tooling |

## Quick start

```bash
docker compose up
```

This starts the NATS server (client port `4222`, monitoring at <http://localhost:8222>) and two demo
agents (`edge-gateway-01`, `sensor-hub-02`). Open a shell on one of them from the command line:

```bash
cd agent
cargo run --example flterm -- --device edge-gateway-01
```

See [`agent/`](agent/README.md) and the [NATS protocol](docs/protocol.md).

## License

[MIT](LICENSE)
