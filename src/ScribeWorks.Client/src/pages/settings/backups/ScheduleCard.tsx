import type { BackupAudioView, BackupScheduleView } from '../../../api/backupsTypes';
import { Field } from './Field';
import type { Draft, DraftChange, FieldError } from './settingsDraft';

const PRESETS = [
  { cron: '0 2 * * *', label: 'Every day at 02:00' },
  { cron: '0 */6 * * *', label: 'Every 6 hours' },
  { cron: '0 2 * * 0', label: 'Sundays at 02:00' },
];
const TWO_COLUMNS = 'grid grid-cols-[minmax(0,1fr)] gap-3 @min-[640px]:grid-cols-2';

type Props = {
  draft: Draft;
  onChange: DraftChange;
  error: FieldError | null;
  // The server's words about draft.cron, null when it couldn't be asked.
  schedule: BackupScheduleView | null;
  audio: BackupAudioView;
};

// The switch, when backups run, how many are kept and whether the audio goes with them.
export function ScheduleCard({ draft, onChange, error, schedule, audio }: Props) {
  // Null is not known, which is not the same as none.
  const nextRuns = draft.enabled ? (schedule?.nextRuns ?? null) : [];
  return (
    <section
      aria-labelledby="backups-schedule-title"
      className="panel grid min-w-0 gap-3 p-4 text-meta"
    >
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h3 id="backups-schedule-title" className="text-base font-bold text-ink">
            Schedule
          </h3>
          <p id="backups-schedule-note" className="text-ink-muted">
            {draft.enabled
              ? 'On. A backup starts by itself at these times.'
              : 'Off. Backups run only when you press Back up now.'}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={draft.enabled}
          aria-labelledby="backups-schedule-title"
          aria-describedby="backups-schedule-note"
          onClick={() => onChange({ enabled: !draft.enabled })}
          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal ${
            draft.enabled ? 'bg-ok' : 'bg-edge-strong'
          }`}
        >
          <span
            aria-hidden="true"
            className={`absolute top-0.5 size-5 rounded-full bg-panel transition-all ${
              draft.enabled ? 'left-[22px]' : 'left-0.5'
            }`}
          />
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {PRESETS.map(({ cron, label }) => (
          <button
            key={cron}
            type="button"
            aria-pressed={draft.cron === cron}
            onClick={() => onChange({ cron })}
            className={`rounded-full border px-2.5 py-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal ${
              draft.cron === cron
                ? 'border-ink font-bold text-ink'
                : 'border-edge-strong text-ink-muted'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className={TWO_COLUMNS}>
        <Field
          label="Times (cron, UTC)"
          name="cron"
          mono
          hint={schedule?.description}
          error={error?.field === 'cron' ? error.message : schedule?.error}
          value={draft.cron}
          onChange={(e) => onChange({ cron: e.target.value })}
        />
        <div className="min-w-0">
          <b id="backups-next-title" className="text-ink">
            Next backups
          </b>
          {nextRuns === null ? null : nextRuns.length > 0 ? (
            <ul aria-labelledby="backups-next-title" className="list-disc pl-4 text-ink">
              {nextRuns.map((run) => (
                <li key={run}>{run}</li>
              ))}
            </ul>
          ) : (
            <p className="text-ink-muted">None.</p>
          )}
        </div>
      </div>
      <div className={TWO_COLUMNS}>
        <Field
          label="Backups to keep"
          name="keepCount"
          type="number"
          inputMode="numeric"
          hint="Older ones are removed after each backup. Audio copies are kept apart from this number."
          error={error?.field === 'keepCount' ? error.message : undefined}
          value={draft.keepCount}
          onChange={(e) => onChange({ keepCount: e.target.value })}
        />
        {audio.inFolder && (
          <div className="min-w-0">
            <b className="text-ink">Audio</b>
            <label className="flex items-start gap-2 text-ink">
              <input
                type="checkbox"
                className="brand-checkbox"
                aria-describedby="backups-audio-note"
                checked={draft.includeAudio}
                onChange={(e) => onChange({ includeAudio: e.target.checked })}
              />
              Copy audio recordings
            </label>
            <p id="backups-audio-note" className="text-ink-muted">
              {audio.note}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
