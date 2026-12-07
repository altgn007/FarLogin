import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api, ApiError } from '../api/client';
import { useAuth } from '../auth/useAuth';
import { StatusBadge } from '../components/StatusBadge';
import { Terminal } from '../components/Terminal';
import { formatDuration, timeAgo } from '../lib/format';
import type { TerminalStatus } from '../lib/terminalSocket';
import { usePolling } from '../lib/usePolling';

const REFRESH_MS = 5000;

export function DevicePage() {
  const { id = '' } = useParams();
  const { token } = useAuth();
  const { data: device, error } = usePolling(() => api.device(id), REFRESH_MS, id);

  // Each "Open terminal" click mounts a fresh <Terminal> (new key) = a new session.
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<TerminalStatus | null>(null);
  const terminalOpen = attempt > 0;
  const live = status?.kind === 'connecting' || status?.kind === 'connected';

  if (error instanceof ApiError && error.status === 404) {
    return <p className="text-zinc-400">Device “{id}” not found.</p>;
  }

  return (
    <section className="flex flex-col gap-6">
      <div>
        <Link to="/" className="text-sm text-zinc-400 hover:text-zinc-100">
          ← Devices
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="font-mono text-2xl font-semibold">{id}</h1>
          {device && <StatusBadge online={device.online} />}
          <Link
            to={`/sessions?deviceId=${encodeURIComponent(id)}`}
            className="ml-auto text-sm text-zinc-400 hover:text-emerald-400"
          >
            Session history →
          </Link>
        </div>
      </div>

      {device && (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            ['Hostname', device.hostname ?? '—'],
            ['OS', device.osVersion ?? device.os ?? '—'],
            ['Architecture', device.arch ?? '—'],
            ['Agent', device.agentVersion ? `v${device.agentVersion}` : '—'],
            ['Uptime', device.uptimeSecs != null ? formatDuration(device.uptimeSecs) : '—'],
            ['Last heartbeat', device.lastSeenAt ? timeAgo(device.lastSeenAt) : 'never'],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg border border-zinc-800 bg-zinc-900/50 px-3 py-2">
              <dt className="text-xs text-zinc-500">{label}</dt>
              <dd className="mt-0.5 truncate text-sm text-zinc-200" title={value}>
                {value}
              </dd>
            </div>
          ))}
        </dl>
      )}

      <div className="overflow-hidden rounded-xl border border-zinc-800 bg-[#0c0c0f] shadow-2xl">
        <div className="flex items-center gap-3 border-b border-zinc-800 bg-zinc-900 px-4 py-2 text-sm">
          <span className="flex gap-1.5" aria-hidden="true">
            <span className="size-3 rounded-full bg-zinc-700" />
            <span className="size-3 rounded-full bg-zinc-700" />
            <span className="size-3 rounded-full bg-zinc-700" />
          </span>
          <span className="font-mono text-xs text-zinc-400">{statusText(status)}</span>
          <div className="ml-auto">
            {live ? (
              <button
                onClick={() => {
                  setAttempt(0);
                  setStatus(null);
                }}
                className="rounded-md border border-zinc-700 px-3 py-1 text-xs text-zinc-300 hover:border-red-500 hover:text-red-400"
              >
                Disconnect
              </button>
            ) : (
              <button
                onClick={() => setAttempt((n) => n + 1)}
                disabled={!device?.online || !token}
                className="rounded-md bg-emerald-500 px-3 py-1 text-xs font-medium text-zinc-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {terminalOpen ? 'Reconnect' : 'Open terminal'}
              </button>
            )}
          </div>
        </div>

        <div className="h-[60vh] p-3">
          {terminalOpen && token ? (
            <Terminal key={attempt} deviceId={id} token={token} onStatus={setStatus} />
          ) : (
            <div className="flex h-full items-center justify-center font-mono text-sm text-zinc-500">
              {device && !device.online
                ? 'Device is offline.'
                : 'Press “Open terminal” to start a shell on this device.'}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function statusText(status: TerminalStatus | null): string {
  switch (status?.kind) {
    case 'connecting':
      return 'connecting…';
    case 'connected':
      return `session ${status.sessionId.slice(0, 8)}`;
    case 'exited':
      return `ended (exit ${status.code})`;
    case 'error':
      return status.message;
    default:
      return 'not connected';
  }
}
