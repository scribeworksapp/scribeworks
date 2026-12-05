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

  return (
    <section aria-labelledby="storage-title" className="grid gap-3">
      <h2 id="storage-title" className="text-base font-bold text-ink">
        Storage
      </h2>
      <dl className="panel grid grid-cols-[160px_1fr] gap-y-2 p-4 text-meta">
        <dt className="text-ink-muted">Audio</dt>
        <dd data-testid="storage-audio" className="font-semibold text-ink">
          {storage.audioLabel}
        </dd>
        <dt className="text-ink-muted">Recordings</dt>
        <dd data-testid="storage-recordings" className="font-semibold text-ink">
          {storage.recordings}
        </dd>
        <dt className="text-ink-muted">Disk</dt>
        <dd data-testid="storage-free" className="font-semibold text-ink">
          {storage.freeLabel}
        </dd>
      </dl>
      <p data-testid="storage-retention" className="text-meta text-ink-muted">
        {storage.retentionLabel}
      </p>
    </section>
  );
}
