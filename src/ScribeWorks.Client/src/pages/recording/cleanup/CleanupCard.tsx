import type { CleanupView } from '../../../api/cleanupTypes';
import { ModeMenu } from './ModeMenu';
import { cleanupTestIds } from './testIds';
import { useRunCleanup } from './useRunCleanup';

export type CleanupCardProps = {
  cleanup: CleanupView;
  recordingId: string;
  // False for a viewer: they see the card but cannot run clean-up.
  canRun?: boolean;
};

// W6: the Clean-up card of the side panel. Hidden until an AI model is set up.
export function CleanupCard({ cleanup, recordingId, canRun = true }: CleanupCardProps) {
  const { run, busy } = useRunCleanup(recordingId);
  if (cleanup.state === 'notSetUp') return null;
  const card = cleanup.card;
  const idle = cleanup.state === 'none' || cleanup.state === 'off';
  // A viewer of an idle recording has nothing to read and nothing to run: no card, not a bare header (SCR-877).
  if (!card && (!idle || !canRun)) return null;

  const rows: [string, string][] = card
    ? [
        ['Mode', card.modeLabel],
        ['Cleaned', card.cleanedLabel],
        ['AI model', card.modelLabel],
        ['Changes', card.changesLabel],
        ['Vocabulary', card.vocabularyLabel],
        ['Kept raw', card.keptRawLabel],
      ]
    : [];

  return (
    <section aria-label="Clean-up" className="panel p-4" data-testid={cleanupTestIds.card}>
      <h2 className="text-xs font-bold tracking-widest text-ink-muted uppercase">Clean-up</h2>
      {card && (
        <dl className="mt-3 grid grid-cols-[96px_1fr] gap-x-3 gap-y-2 text-sm">
          {rows.map(([name, value]) => (
            <div key={name} className="contents">
              <dt className="text-ink-muted">{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {canRun && card && (
        <button type="button" className="btn-ghost mt-3" disabled={busy} onClick={() => void run()}>
          Clean up again
        </button>
      )}
      {idle && (
        <div className="mt-3">
          <ModeMenu cleanup={cleanup} recordingId={recordingId} variant="banner" canRun={canRun} />
        </div>
      )}
    </section>
  );
}
