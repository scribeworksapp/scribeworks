import { useCallback, useEffect, useRef, useState } from 'react';
import { backupsApi } from '../../../api/backups';
import type { BackupsView } from '../../../api/backupsTypes';
import { CoverageCard } from './CoverageCard';
import { HistoryCard } from './HistoryCard';
import { StatusCard } from './StatusCard';

const LOAD_FAILED = "Couldn't load this. Try again.";
const RUNNING_RE_READ_MS = 3000;

// Settings > Backups (admins only): the page view. It reads the whole view once, and every 3 seconds while a backup
// runs. A card that writes gives the view the server answered back through onUpdated.
export function BackupsSection() {
  const [view, setView] = useState<BackupsView | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Reads and writes are numbered as they start, so a slow read never replaces an answer that came after it. Reads can
  // overlap here, so a read is only dropped once a newer one has answered: a server slower than 3 seconds still shows.
  const latest = useRef(0);
  const shown = useRef(0);

  const read = useCallback(() => {
    const mine = ++latest.current;
    backupsApi.get().then(
      (loaded) => {
        if (mine < shown.current) return;
        shown.current = mine;
        setView(loaded);
        setError(null);
      },
      // Shown only while there is no page yet; a failed re-read is tried again.
      () => setError(LOAD_FAILED),
    );
  }, []);

  useEffect(() => read(), [read]);

  const running = view?.status.kind === 'running';
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(read, RUNNING_RE_READ_MS);
    return () => clearInterval(timer);
  }, [running, read]);

  const onUpdated = (written: BackupsView) => {
    shown.current = ++latest.current;
    setView(written);
    setError(null);
  };
  // TODO: the form sets this while Back up now must wait for it.
  const blocked = false;

  return (
    <section
      aria-labelledby="backups-title"
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4"
    >
      <h2 id="backups-title" className="text-lg font-bold text-ink">
        Backups
      </h2>
      <p className="-mt-3 text-ink-muted">
        Encrypted copies of this server's data, kept somewhere else.
      </p>
      {error && view === null && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      {view && (
        <>
          <StatusCard status={view.status} blocked={blocked} onUpdated={onUpdated} />
          <CoverageCard coverage={view.coverage} />
          {/* TODO: the destination, schedule, passphrase and Save form goes here. */}
          <HistoryCard history={view.history} />
        </>
      )}
    </section>
  );
}
