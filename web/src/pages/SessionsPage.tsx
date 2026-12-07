import { Link, useSearchParams } from 'react-router';
import { api } from '../api/client';
import { formatDateTime, formatDuration } from '../lib/format';
import { usePolling } from '../lib/usePolling';

const REFRESH_MS = 10_000;

export function SessionsPage() {
  const [params] = useSearchParams();
  const deviceId = params.get('deviceId') ?? undefined;
  const { data: sessions, error } = usePolling(() => api.sessions(deviceId), REFRESH_MS, deviceId);

  return (
    <section>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">Sessions</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Audit log of terminal sessions
          {deviceId && (
            <>
              {' '}
              on <span className="font-mono">{deviceId}</span>
            </>
          )}
          .
          {deviceId && (
            <Link to="/sessions" className="ml-2 text-emerald-400 hover:underline">
              Show all
            </Link>
          )}
        </p>
      </div>

      {error && (
        <p className="mb-4 rounded-md border border-red-900 bg-red-950/40 px-3 py-2 text-sm text-red-300">
          Could not load sessions: {error.message}
        </p>
      )}

      {sessions?.length === 0 && (
        <div className="rounded-xl border border-dashed border-zinc-800 p-10 text-center text-zinc-400">
          No sessions yet.
        </div>
      )}

      {sessions && sessions.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-zinc-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-900 text-xs tracking-wide text-zinc-400 uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">Started</th>
                <th className="px-4 py-3 font-medium">Device</th>
                <th className="px-4 py-3 font-medium">User</th>
                <th className="hidden px-4 py-3 font-medium md:table-cell">Client IP</th>
                <th className="px-4 py-3 font-medium">Duration</th>
                <th className="px-4 py-3 font-medium">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800">
              {sessions.map((s) => {
                const seconds = s.endedAt
                  ? (Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 1000
                  : null;
                return (
                  <tr key={s.id}>
                    <td className="px-4 py-3 text-zinc-300">{formatDateTime(s.startedAt)}</td>
                    <td className="px-4 py-3">
                      <Link to={`/devices/${s.deviceId}`} className="hover:text-emerald-400">
                        {s.deviceId}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-zinc-300">{s.username}</td>
                    <td className="hidden px-4 py-3 font-mono text-xs text-zinc-400 md:table-cell">
                      {s.clientIp ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-zinc-300">
                      {seconds === null ? '—' : formatDuration(seconds)}
                    </td>
                    <td className="px-4 py-3">
                      {s.endedAt === null ? (
                        <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-400 ring-1 ring-emerald-500/30">
                          active
                        </span>
                      ) : (
                        <span className="font-mono text-xs text-zinc-400">
                          exit {s.exitCode ?? '?'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
