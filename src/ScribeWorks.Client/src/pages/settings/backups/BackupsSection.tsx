import { useEffect, useState } from 'react';
import { backupsApi } from '../../../api/backups';
import type { BackupsView } from '../../../api/backupsTypes';

const LOAD_FAILED = "Couldn't load this. Try again.";

// Settings > Backups (admins only): reads the whole page view and shows where backups stand.
export function BackupsSection() {
  const [view, setView] = useState<BackupsView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let gone = false;
    backupsApi.get().then(
      (loaded) => {
        if (!gone) setView(loaded);
      },
      () => {
        if (!gone) setError(LOAD_FAILED);
      },
    );
    return () => {
      gone = true;
    };
  }, []);

  return (
    <section aria-labelledby="backups-title" className="grid gap-4">
      <h2 id="backups-title" className="text-lg font-bold text-ink">
        Backups
      </h2>
      <p className="-mt-3 text-ink-muted">
        Encrypted copies of this server's data, kept somewhere else.
      </p>
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      {view && (
        <div className="grid gap-1.5" data-testid="backups-status">
          <p className="font-bold text-ink">{view.status.label}</p>
          <p className="text-ink">{view.status.text}</p>
        </div>
      )}
      {/* TODO: the cards for the notice and Back up now, coverage, destination, schedule, passphrase, Save and history
          come later. */}
    </section>
  );
}
