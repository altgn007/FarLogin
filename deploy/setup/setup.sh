#!/bin/sh
# Creates the development secrets once, into the `secrets` volume:
#
#   public/  ca.pem                          → agents (trust anchor)
#   nats/    server.pem server.key resolver.conf
#   web/     server.pem server.key           → nginx (HTTPS for enrollment)
#   server/  ca.pem backend.creds account.pub account-signing.nk
#
# Each service mounts only its own sub-directory (least privilege).
# Delete the volume (`docker compose down -v`) to start over.
set -eu

OUT=/secrets
if [ -f "$OUT/.done" ]; then
  echo "setup: secrets already exist, nothing to do"
  exit 0
fi

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$OUT/public" "$OUT/nats" "$OUT/web" "$OUT/server"

echo "setup: creating TLS certificate authority and server certificate"
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 3650 \
  -subj "/CN=FarLogin Development CA" \
  -keyout "$WORK/ca.key" -out "$OUT/public/ca.pem" 2>/dev/null

openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes \
  -subj "/CN=farlogin-dev" \
  -keyout "$WORK/server.key" -out "$WORK/server.csr" 2>/dev/null

# The names clients use to reach the services: inside docker (nats, web) and from the host.
cat > "$WORK/server.ext" <<EXT
subjectAltName = DNS:nats, DNS:web, DNS:localhost, IP:127.0.0.1
basicConstraints = CA:FALSE
keyUsage = digitalSignature
extendedKeyUsage = serverAuth
EXT
openssl x509 -req -in "$WORK/server.csr" -CA "$OUT/public/ca.pem" -CAkey "$WORK/ca.key" \
  -CAcreateserial -days 825 -extfile "$WORK/server.ext" -out "$WORK/server.pem" 2>/dev/null
# The CA key is deleted with $WORK: nobody can issue further certificates.

for dir in nats web; do
  cp "$WORK/server.pem" "$WORK/server.key" "$OUT/$dir/"
done
cp "$OUT/public/ca.pem" "$OUT/server/ca.pem"

echo "setup: creating NATS operator, account and backend user"
export NKEYS_PATH="$WORK/nkeys" NSC_HOME="$WORK/nsc"
nsc env --store "$WORK/stores" >/dev/null 2>&1
nsc add operator --name farlogin --sys --generate-signing-key >/dev/null 2>&1
nsc add account --name FARLOGIN >/dev/null 2>&1

# Signing key the backend uses to issue per-device credentials. It can sign
# users for this account but cannot change the account itself.
nk -gen account > "$OUT/server/account-signing.nk"
nsc edit account --name FARLOGIN --sk "$(nk -inkey "$OUT/server/account-signing.nk" -pubout)" >/dev/null 2>&1
nsc describe account FARLOGIN --field sub | tr -d '"' > "$OUT/server/account.pub"

# The backend may use every FarLogin subject plus reply inboxes for request/reply.
nsc add user --account FARLOGIN --name backend \
  --allow-pubsub 'fl.>' --allow-pubsub '_INBOX.>' >/dev/null 2>&1
nsc generate creds --account FARLOGIN --name backend > "$OUT/server/backend.creds"

# Operator and account JWTs for the NATS server (memory resolver: no extra service).
nsc generate config --mem-resolver --config-file "$OUT/nats/resolver.conf" >/dev/null 2>&1

# Private keys readable only by their owner; the server container runs as uid 1000 (node).
chmod 644 "$OUT"/*/*.pem "$OUT/nats/resolver.conf" "$OUT/server/account.pub"
chmod 600 "$OUT"/*/*.key "$OUT/server/account-signing.nk" "$OUT/server/backend.creds"
chown -R 1000:1000 "$OUT/server"

touch "$OUT/.done"
echo "setup: done"
