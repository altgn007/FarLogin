#!/usr/bin/env node
/**
 * End-to-end smoke test of a running docker compose stack, with no dependencies
 * (Node 22+: global fetch and WebSocket). Used by CI; also handy locally:
 *
 *   docker compose up -d --build && node deploy/smoke-test.mjs
 *
 * Checks: sign-in, both demo devices enroll and come online, a terminal
 * session runs a command and returns its output and exit code, and the audit
 * log recorded the enrollments.
 */
const baseUrl = process.env.FARLOGIN_URL ?? 'http://localhost:8080';
const password = process.env.ADMIN_PASSWORD ?? 'farlogin';
const expectedDevices = ['edge-gateway-01', 'sensor-hub-02'];
const deadline = Date.now() + Number(process.env.SMOKE_TIMEOUT_SECS ?? 180) * 1000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const step = (text) => console.log(`✔ ${text}`);

async function api(path, { token, ...init } = {}) {
  const response = await fetch(`${baseUrl}/api${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.json();
}

/** Retries `fn` until it returns a truthy value or the deadline passes. */
async function eventually(what, fn) {
  let lastError;
  while (Date.now() < deadline) {
    try {
      const result = await fn();
      if (result) return result;
    } catch (err) {
      lastError = err;
    }
    await sleep(2000);
  }
  throw new Error(`timed out waiting for ${what}${lastError ? `: ${lastError.message}` : ''}`);
}

function runCommand(token, deviceId, command) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${baseUrl.replace(/^http/, 'ws')}/ws/terminal`);
    ws.binaryType = 'arraybuffer';
    let output = '';
    const timer = setTimeout(() => reject(new Error('terminal session timed out')), 20_000);

    ws.onopen = () => ws.send(JSON.stringify({ type: 'open', token, deviceId, cols: 80, rows: 24 }));
    ws.onmessage = ({ data }) => {
      if (typeof data !== 'string') {
        output += new TextDecoder().decode(data);
        return;
      }
      const msg = JSON.parse(data);
      if (msg.type === 'opened') ws.send(new TextEncoder().encode(`${command}\nexit 7\n`));
      if (msg.type === 'error') reject(new Error(msg.message));
      if (msg.type === 'exit') {
        clearTimeout(timer);
        resolve({ output, code: msg.code });
      }
    };
    ws.onerror = () => reject(new Error('WebSocket error'));
  });
}

const { accessToken: token } = await eventually('sign-in', () =>
  api('/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password }) }),
);
step('signed in');

await eventually('demo devices online', async () => {
  const devices = await api('/devices', { token });
  const online = new Set(devices.filter((d) => d.online).map((d) => d.id));
  return expectedDevices.every((id) => online.has(id));
});
step(`devices online: ${expectedDevices.join(', ')}`);

const marker = `smoke-${Date.now()}`;
const { output, code } = await runCommand(token, expectedDevices[0], `echo ${marker}`);
// Drop terminal escape sequences (e.g. bracketed-paste mode) before comparing.
const plain = output.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
if (!plain.split(/\r?\n/).some((line) => line.trim() === marker)) {
  throw new Error(`command output did not contain ${marker}:\n${output}`);
}
if (code !== 7) throw new Error(`expected exit code 7, got ${code}`);
step('terminal session ran a command and returned its exit code');

const audit = await api('/audit', { token });
const enrolled = audit.filter((e) => e.action === 'device.enrolled').map((e) => e.deviceId);
if (!expectedDevices.every((id) => enrolled.includes(id))) {
  throw new Error(`audit log is missing enrollments: ${JSON.stringify(enrolled)}`);
}
step('audit log recorded the enrollments');
console.log('\nSmoke test passed.');
