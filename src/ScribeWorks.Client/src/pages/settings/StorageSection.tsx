import { useEffect, useState } from 'react';
import { getStorage } from '../../api/storage';
import type { Storage } from '../../api/recordingsTypes';
import { useLiveEvent, useReReadOnLive } from '../../realtime/hooks';
import { useMe } from '../../SignInGate';

// Settings > Storage (W5, D24): disk use and the retention rule. Admins only: it renders nothing for anyone else and
// doesn't ask the server (nothing shows until /api/me has said so).
export function StorageSection() {
  const me = useMe();
  const isAdmin = me?.isAdmin === true;
  const [storage, setStorage] = useState<Storage | null>(null);
  const [reRead, setReRead] = useState(0);
  const reReadNow = () => setReRead((n) => n + 1);

  // Recordings added, changed or deleted anywhere change the figures; a connection that comes back may have missed some.
  useLiveEvent((e) => {
    if (e.type === 'recordingChanged' || e.type === 'recordingDeleted') reReadNow();
  });
  useReReadOnLive(reReadNow);

  // Latest wins: the cleanup marks an older request stale, so its late answer never overwrites a newer one.
  useEffect(() => {
    if (!isAdmin) return;
    let live = true;
    getStorage().then(
      (view) => {
        if (live) setStorage(view);
      },
      () => {
        // Deliberate: a failed read keeps the figures already shown; the next change or reconnect reads again.
      },
    );
    return () => {
      live = false;
    };
  }, [isAdmin, reRead]);

  if (!isAdmin) return null;
  if (storage === null) return <p className="text-meta text-ink-muted">Loading storage…</p>;

  const rows = [
    { label: 'Audio', testId: 'storage-audio', value: storage.audioLabel },
    { label: 'Recordings', testId: 'storage-recordings', value: String(storage.recordings) },
    { label: 'Disk', testId: 'storage-free', value: storage.freeLabel },
  ];

  return (
    <section aria-labelledby="storage-title" className="panel grid gap-3 p-6">
      <h2 id="storage-title" className="text-lg font-bold text-ink">
        Storage
      </h2>
      <p data-testid="storage-retention" className="text-meta text-ink-muted">
        {storage.retentionLabel}
      </p>
      <div className="overflow-hidden rounded-panel border border-edge">
        <table className="w-full border-collapse text-meta">
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.label} className={index === 0 ? '' : 'border-t border-edge'}>
                <th scope="row" className="px-3 py-2.5 text-left font-normal text-ink-muted">
                  {row.label}
                </th>
                <td
                  data-testid={row.testId}
                  className="px-3 py-2.5 text-right font-mono font-semibold text-ink"
                >
                  {row.value}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
