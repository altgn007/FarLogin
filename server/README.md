# server

NestJS backend: login (JWT), device enrollment with one-time tokens, NATS credential
issuing, device registry fed by agent heartbeats, audit log, and the WebSocket ↔ NATS
bridge that connects a browser terminal to a device.

- REST API under `/api`, OpenAPI / Swagger UI at **<http://localhost:3000/api/docs>**
- Terminal WebSocket at `/ws/terminal` — protocol in [`docs/protocol.md`](../docs/protocol.md)
- PostgreSQL via Prisma ([`prisma/schema.prisma`](prisma/schema.prisma))

## Run with Docker

From the repository root, `docker compose up -d --build` starts the server together
with NATS, PostgreSQL and the demo agents. On start the container applies database
migrations and creates the admin user (default `admin` / `farlogin`; override in a
root `.env`, see [`../.env.example`](../.env.example)).

## Run locally

```bash
docker compose up -d nats postgres agent-1 agent-2   # from the repository root
docker compose cp setup:/secrets/server server/.secrets   # NATS creds, CA, signing key (git-ignored)
cd server
cp .env.example .env        # then set JWT_SECRET and ADMIN_PASSWORD
npm install
npx prisma migrate dev      # create the tables
npm run build && npm run seed
npm run start:dev
```

> Stop the `server` container first if it is running, or both will want port 3000.

## Try it without the web UI

```bash
ADMIN_PASSWORD=farlogin node scripts/try-terminal.mjs edge-gateway-01 "uname -a"
```

It logs in, lists devices and runs the command through the WebSocket bridge.

## API

| Method | Path              | Description                                   |
| ------ | ----------------- | --------------------------------------------- |
| POST   | `/api/auth/login` | `{username, password}` → `{accessToken}`      |
| GET    | `/api/auth/me`    | Current user                                  |
| GET    | `/api/devices`    | Devices with `online` status                  |
| GET    | `/api/devices/:id`| One device                                    |
| GET    | `/api/sessions`   | Session audit log (`?deviceId=&limit=`)       |
| POST   | `/api/enrollments`| `{deviceId}` → one-time enrollment token      |
| POST   | `/api/enroll`     | Agent: `{token, deviceId, publicKey}` → NATS JWT (no user token; rate-limited) |
| GET    | `/api/audit`      | Security events: sign-ins, enrollments (`?limit=`) |
| GET    | `/api/health`     | Liveness probe (no token needed)              |

All routes except login, enroll and health need `Authorization: Bearer <token>`.
Login and enroll allow 10 requests per minute per client IP.

## Configuration

See [`.env.example`](.env.example): `DATABASE_URL`, `NATS_URL` and the NATS secret files
(`NATS_CA_FILE`, `NATS_CREDS_FILE`, `NATS_ACCOUNT_PUBLIC_KEY_FILE`,
`NATS_ACCOUNT_SIGNING_KEY_FILE`), `PUBLIC_NATS_URL` / `PUBLIC_ENROLL_URL` (what new devices
are told), `ENROLLMENT_TTL_SECS`, `DEMO_ENROLLMENT_TOKENS` (demo only), `JWT_SECRET` (≥ 32 chars),
`JWT_TTL_SECS`, `ADMIN_USERNAME` / `ADMIN_PASSWORD` (seed only), `DEVICE_OFFLINE_AFTER_SECS`,
`TRUST_PROXY` (take the audit-log client IP from `X-Forwarded-For`; only behind a reverse proxy).
Invalid configuration stops the server at startup with a list of problems.

## Code tour

| Path                              | Responsibility                                              |
| --------------------------------- | ----------------------------------------------------------- |
| `src/main.ts`, `src/app.setup.ts` | Bootstrap, global prefix, validation, WebSocket adapter, Swagger |
| `src/config/env.ts`               | Environment validation                                      |
| `src/auth/`                       | Login, JWT, global guard, scrypt password hashing           |
| `src/enrollment/`                 | One-time tokens (hashed), atomic claim, device JWT issuing  |
| `src/nats/device-credentials.ts`  | Per-device NATS permissions, JWT signing with the account key |
| `src/audit/`                      | Audit events and `/api/audit`                               |
| `src/devices/`                    | Heartbeats of enrolled devices → `Device` table, online status |
| `src/sessions/terminal.service.ts`| NATS side of a terminal session                             |
| `src/sessions/terminal.gateway.ts`| WebSocket side: auth, bridging, audit records               |
| `src/sessions/sessions.service.ts`| Audit log queries                                           |
| `src/nats/`, `src/prisma/`        | Shared NATS connection and Prisma client                    |
| `src/seed.ts`                     | Creates the admin user                                      |

## Development

```bash
npm run lint          # oxlint
npm run format:check  # prettier
npm test              # unit tests (Vitest)
npm run test:e2e      # HTTP tests against the real AppModule with fake DB/NATS
```
