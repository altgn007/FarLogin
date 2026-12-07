# web

React + Vite + TypeScript web UI with an in-browser terminal (xterm.js), styled with Tailwind CSS.

Pages: sign-in, device list with live status, device detail with terminal, add device
(one-time enrollment token + install command), session history, audit log.

## Run with Docker

`docker compose up -d --build` from the repository root, then open **<http://localhost:8080>**
and sign in as `admin` / `farlogin` (or <https://localhost:8443>, same app over TLS with
the dev CA). In the container nginx serves the built app and
forwards `/api` and `/ws` to the backend ([`nginx.conf`](nginx.conf)), so the browser sees a
single origin.

## Run locally

```bash
docker compose up -d   # backend, NATS, database and demo agents (from the repository root)
cd web
npm install
npm run dev            # http://localhost:5173
```

The Vite dev server proxies `/api` and `/ws` to `http://localhost:3000`
(override with `FARLOGIN_BACKEND`).

## Code tour

| Path                          | Responsibility                                              |
| ----------------------------- | ----------------------------------------------------------- |
| `src/App.tsx`                 | Routes; protected pages; lazy-loaded terminal page          |
| `src/api/client.ts`           | `fetch` wrapper: bearer token, errors, 401 → sign out       |
| `src/auth/`                   | Token storage (with expiry check), auth context and hook    |
| `src/lib/terminalSocket.ts`   | WebSocket terminal protocol (see `docs/protocol.md`)        |
| `src/components/Terminal.tsx` | xterm.js + fit addon wired to the socket, resize handling   |
| `src/lib/usePolling.ts`       | Periodic refresh of device and session lists                |
| `src/lib/installCommand.ts`   | Builds the copy-paste agent install commands                |
| `src/pages/`                  | Login, devices, device + terminal, add device, sessions, audit |

## Development

```bash
npm run lint          # oxlint
npm run format:check  # prettier (with Tailwind class sorting)
npm test              # Vitest
npm run build         # type check + production build
```
