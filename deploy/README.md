# deploy

Infrastructure for running FarLogin locally.

- `docker-compose.yml` — all services: a one-shot `setup` container, NATS, PostgreSQL, the backend, the web UI (nginx, ports 8080 and 8443) and two demo agents ("fake IoT devices"). Included by the root `compose.yaml`.
- `setup/setup.sh` — runs once on first start: creates a dev CA and server certificates (the CA key is deleted after signing), the NATS operator, the `FARLOGIN` account with a signing key, and the backend's NATS credentials. Everything goes into the `secrets` volume; each service mounts only its own subdirectory, read-only.
- `nats/nats.conf` — NATS with mandatory TLS and JWT (operator mode) authentication.
- Settings can be overridden in a root `.env` file; see [`../.env.example`](../.env.example).

See [`docs/security.md`](../docs/security.md) for the security model.

## Run

From the repository root:

```bash
docker compose up -d --build
docker compose ps
```

NATS monitoring: <http://localhost:8222>

To use the NATS CLI without installing it, run it from the `nats-box` image on the same
network with the backend's credentials (which may use any `fl.>` subject):

```bash
docker run --rm -it --network farlogin_default -v farlogin_secrets:/s:ro natsio/nats-box \
  nats -s tls://nats:4222 --tlsca /s/server/ca.pem --creds /s/server/backend.creds sub "fl.>"
```

Start from scratch (new keys, no devices): `docker compose down -v`.

## End-to-end checks

With the stack running (CI runs both after `docker compose up -d --build`):

```bash
node deploy/smoke-test.mjs        # sign-in, enrollment, a real terminal command, audit log
sh deploy/check-permissions.sh    # a device's creds are denied on another device's subjects
```

The smoke test needs only Node 22+ (built-in `fetch` and `WebSocket`); the permission check
runs the NATS CLI from the `nats-box` image.
