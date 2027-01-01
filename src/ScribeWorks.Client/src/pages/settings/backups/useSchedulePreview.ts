import { useEffect, useState } from 'react';
import { backupsApi } from '../../../api/backups';
import type { BackupScheduleView } from '../../../api/backupsTypes';

const PAUSE_MS = 400;

// The server's words about the typed times. The page's own schedule covers the saved ones; for anything else this asks
// after a short pause, and an answer for times that have changed since is ignored.
export function useSchedulePreview(
  cron: string,
  enabled: boolean,
  saved: { cron: string; schedule: BackupScheduleView },
): BackupScheduleView {
  const { schedule } = saved;
  // The page gives no next runs while its schedule is off, so switching it on needs the preview too.
  const covered =
    cron === saved.cron && (!enabled || !schedule.valid || schedule.nextRuns.length > 0);
  const [preview, setPreview] = useState<BackupScheduleView | null>(null);

  useEffect(() => {
    if (covered) return;
    let current = true;
    const timer = setTimeout(() => {
      // A preview that fails leaves the last answer; Save still checks the times.
      backupsApi.schedulePreview(cron).then(
        (answer) => current && setPreview(answer),
        () => undefined,
      );
    }, PAUSE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [cron, covered]);

  return covered ? schedule : (preview ?? schedule);
}
