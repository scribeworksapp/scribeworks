import { useEffect, useState } from 'react';
import { backupsApi } from '../../../api/backups';
import type { BackupScheduleView } from '../../../api/backupsTypes';

const PAUSE_MS = 400;

// The server's words about the typed times. The page's own schedule covers the saved ones; for anything else this asks
// after a short pause, and an answer for times that have changed since is ignored. Null is a preview that failed.
export function useSchedulePreview(
  cron: string,
  enabled: boolean,
  saved: { cron: string; schedule: BackupScheduleView },
): BackupScheduleView | null {
  const { schedule } = saved;
  // The page gives no next runs while its schedule is off, so switching it on needs the preview too.
  const covered =
    cron === saved.cron && (!enabled || !schedule.valid || schedule.nextRuns.length > 0);
  const [preview, setPreview] = useState<BackupScheduleView | null | undefined>(undefined);

  useEffect(() => {
    if (covered) return;
    let current = true;
    const timer = setTimeout(() => {
      // A preview that fails takes the old words and dates with it; Save still checks the times.
      backupsApi.schedulePreview(cron).then(
        (answer) => current && setPreview(answer),
        () => current && setPreview(null),
      );
    }, PAUSE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [cron, covered]);

  return covered ? schedule : preview === undefined ? schedule : preview;
}
