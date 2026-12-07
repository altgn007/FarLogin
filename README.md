# FarLogin

Browser-based remote terminal access to IoT and field devices behind NAT/CGNAT — no open ports, no VPN, no SSH server.

> 🚧 Work in progress. Full documentation, architecture diagram and demo will be added as the prototype matures.

## Repository layout

| Path      | Component                                   |
| --------- | ------------------------------------------- |
| `agent/`  | **FLNode** — lightweight device agent (Rust) |
| `server/` | Backend API and WebSocket ↔ NATS bridge (NestJS) |
| `web/`    | Web UI with an in-browser terminal (React + xterm.js) |
| `deploy/` | Docker Compose, NATS configuration, certificate and key setup |

## Quick start

```bash
docker compose up
```

Then open **<http://localhost:8080>**, sign in as `admin` / `farlogin`, pick a device and
press **Open terminal**.

This generates TLS certificates and NATS keys, then starts NATS (TLS + JWT auth),
PostgreSQL, the backend, the web UI and two demo agents (`edge-gateway-01`,
`sensor-hub-02`) that play the role of IoT devices. The agents enroll on first start
with one-time tokens and get NATS credentials that only cover their own subjects.

To add another device, press **+ Add device**: the UI shows a one-time token and a
ready-to-paste `docker run` command.

Other ways in:

- Swagger UI: <http://localhost:3000/api/docs>
- The same UI over HTTPS: <https://localhost:8443> (self-signed dev CA)
- Through the backend from a script:
  `cd server && ADMIN_PASSWORD=farlogin node scripts/try-terminal.mjs edge-gateway-01 "uname -a"`
- Directly over NATS with `flterm`, see [`agent/`](agent/README.md#try-a-terminal-session-flterm)

See [`agent/`](agent/README.md), [`server/`](server/README.md), [`web/`](web/README.md),
the [protocols](docs/protocol.md) and the [security model](docs/security.md).

## License

[MIT](LICENSE)
