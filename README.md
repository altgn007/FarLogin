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

Currently this starts only the NATS server (client port `4222`, monitoring at <http://localhost:8222>).

## License

[MIT](LICENSE)
