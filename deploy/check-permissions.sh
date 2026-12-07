#!/bin/sh
# Verifies NATS authorization on a running docker compose stack: with the
# credentials of demo device edge-gateway-01, everything that touches
# sensor-hub-02 must be denied, while its own heartbeat is allowed.
#
#   sh deploy/check-permissions.sh
set -u
export MSYS_NO_PATHCONV=1 # Git Bash on Windows: don't rewrite container paths

as_device() {
  docker run --rm --network farlogin_default \
    -v farlogin_agent1-data:/agent:ro -v farlogin_secrets:/secrets:ro \
    natsio/nats-box:latest timeout 5 \
    nats -s tls://nats:4222 --tlsca /secrets/public/ca.pem --creds /agent/flnode.creds "$@" 2>&1
}

failures=0
expect() {
  wanted="$1" description="$2"
  shift 2
  if as_device "$@" | grep -q "$wanted"; then
    echo "✔ $description"
  else
    echo "✘ $description (expected \"$wanted\")"
    failures=$((failures + 1))
  fi
}

expect "Permissions Violation" "cannot subscribe to another device's sessions" \
  sub 'fl.dev.sensor-hub-02.sess.>'
expect "Permissions Violation" "cannot publish another device's heartbeat" \
  pub fl.dev.sensor-hub-02.heartbeat '{}'
expect "Permissions Violation" "cannot open a session on another device" \
  req fl.dev.sensor-hub-02.sess.open '{}' --timeout 2s
expect "Permissions Violation" "cannot open a session on itself either" \
  req fl.dev.edge-gateway-01.sess.open '{}' --timeout 2s
expect "Published" "can publish its own heartbeat" \
  pub fl.dev.edge-gateway-01.heartbeat '{}'

[ "$failures" -eq 0 ] || exit 1
echo "Permission checks passed."
