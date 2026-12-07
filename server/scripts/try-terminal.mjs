#!/usr/bin/env node
/**
 * Exercises the backend end to end without the web UI:
 * logs in, lists devices, opens a terminal over the WebSocket and runs a command.
 *
 *   node scripts/try-terminal.mjs [deviceId] [command]
 *
 * Environment: FARLOGIN_URL (default http://localhost:3000),
 *              ADMIN_USERNAME (default admin), ADMIN_PASSWORD (required).
 */
import WebSocket from 'ws';

const baseUrl = process.env.FARLOGIN_URL ?? 'http://localhost:3000';
const username = process.env.ADMIN_USERNAME ?? 'admin';
const password = process.env.ADMIN_PASSWORD;
const [deviceArg, command = 'uname -a; uptime'] = process.argv.slice(2);

if (!password) {
  console.error('Set ADMIN_PASSWORD (and optionally ADMIN_USERNAME, FARLOGIN_URL).');
  process.exit(2);
}

async function api(path, init = {}) {
  const response = await fetch(`${baseUrl}/api${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...init.headers },
  });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status} ${await response.text()}`);
  return response.json();
}

const { accessToken } = await api('/auth/login', {
  method: 'POST',
  body: JSON.stringify({ username, password }),
});
console.log('✔ logged in');

const devices = await api('/devices', { headers: { authorization: `Bearer ${accessToken}` } });
console.table(devices.map(({ id, hostname, arch, online }) => ({ id, hostname, arch, online })));

const deviceId = deviceArg ?? devices.find((d) => d.online)?.id;
if (!deviceId) throw new Error('no online device');

const ws = new WebSocket(baseUrl.replace(/^http/, 'ws') + '/ws/terminal');
ws.on('open', () => {
  ws.send(JSON.stringify({ type: 'open', token: accessToken, deviceId, cols: 120, rows: 30 }));
});
ws.on('message', (data, isBinary) => {
  if (isBinary) {
    process.stdout.write(data);
    return;
  }
  const msg = JSON.parse(data.toString());
  if (msg.type === 'opened') {
    console.log(`✔ session ${msg.sessionId} opened on ${deviceId}\n`);
    ws.send(Buffer.from(`${command}\nexit\n`)); // input is sent as binary frames
  } else if (msg.type === 'exit') {
    console.log(`\n✔ shell exited with code ${msg.code}`);
  } else if (msg.type === 'error') {
    console.error(`✘ ${msg.message}`);
  }
});
ws.on('close', (code) => process.exit(code === 1000 ? 0 : 1));
