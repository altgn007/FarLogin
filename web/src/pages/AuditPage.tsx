import { Link } from 'react-router';
import { api } from '../api/client';
import { formatDateTime } from '../lib/format';
import { usePolling } from '../lib/usePolling';

const REFRESH_MS = 10_000;

/** Color per kind of event: failures stand out. */
function actionClass(action: string): string {
  if (action.endsWith('failed') || action.endsWith('rejected')) {
    return 'bg-red-500/10 text-red-300 ring-red-500/30';
  }
  if (action === 'device.enrolled') return 'bg-emerald-500/10 text-emerald-400 ring-emerald-500/30';
  return 'bg-zinc-500/10 text-zinc-300 ring-zinc-500/30';
}

export function AuditPage() {
  const { data: events, error } = usePolling(api.audit, REFRESH_MS);

  return (
    <section>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">Audit log</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Sign-ins and device enrollments. Terminal sessions are under{' '}
          <Link to="/sessions" className="text-emerald-400 hover:underline">
            Sessions
          </Link>
          .
        </p>
      </div>

      {error && (
        <p className="mb-4 rounded-md border border-red-900 bg-red-950/40 px-3 py-2 text-sm text-red-300">
          Could not load the audit log: {error.message}
        </p>
      )}

      {events?.length === 0 && (
        <div className="rounded-xl border border-dashed border-zinc-800 p-10 text-center text-zinc-400">
          No events yet.
        </div>
      )}

      {events && events.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-zinc-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-900 text-xs tracking-wide text-zinc-400 uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">Time</th>
                <th className="px-4 py-3 font-medium">Event</th>
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">Device</th>
                <th className="hidden px-4 py-3 font-medium md:table-cell">IP</th>
                <th className="hidden px-4 py-3 font-medium lg:table-cell">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800">
              {events.map((e) => (
                <tr key={e.id}>
                  <td className="px-4 py-3 whitespace-nowrap text-zinc-300">
                    {formatDateTime(e.createdAt)}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-xs whitespace-nowrap ring-1 ${actionClass(e.action)}`}
                    >
                      {e.action}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-zinc-300">{e.username ?? '—'}</td>
                  <td className="px-4 py-3">
                    {e.deviceId ? (
                      <Link to={`/devices/${e.deviceId}`} className="hover:text-emerald-400">
                        {e.deviceId}
                      </Link>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="hidden px-4 py-3 font-mono text-xs text-zinc-400 md:table-cell">
                    {e.ip ?? '—'}
                  </td>
                  <td
                    className="hidden max-w-xs truncate px-4 py-3 font-mono text-xs text-zinc-500 lg:table-cell"
                    title={e.detail ?? undefined}
                  >
                    {e.detail ?? '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
