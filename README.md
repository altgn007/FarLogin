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

This starts NATS, PostgreSQL, the backend and two demo agents (`edge-gateway-01`,
`sensor-hub-02`). Then:

- Swagger UI: <http://localhost:3000/api/docs> (log in as `admin` / `farlogin`)
- Open a terminal through the backend:
  `cd server && ADMIN_PASSWORD=farlogin node scripts/try-terminal.mjs edge-gateway-01 "uname -a"`
- Or talk to a device directly over NATS:
  `cd agent && cargo run --example flterm -- --device edge-gateway-01`

See [`agent/`](agent/README.md), [`server/`](server/README.md) and the [protocols](docs/protocol.md).

## License

[MIT](LICENSE)
