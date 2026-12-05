import { summaryTestIds } from './testIds';
import type { CardProps } from './types';
import type { PendingRegenerate } from './useRegenerate';

// Regenerate with the current template. The confirm step comes from useRegenerate, only over hand edits.
export function RegenerateButton({
  card,
  busy,
  onRegenerate,
}: Pick<CardProps, 'card'> & { busy: boolean; onRegenerate: () => void }) {
  if (card.state !== 'ready') return <span data-testid={summaryTestIds.regenerateButton} />;
  return (
    <span className="inline-flex items-center gap-2" data-testid={summaryTestIds.regenerateButton}>
      <button
        type="button"
        className="btn-ghost"
        disabled={busy || card.regenerating !== null}
        onClick={onRegenerate}
      >
        Regenerate
      </button>
      {card.olderTemplateVersion && (
        <span className="text-meta text-ink-dim">made with an older version</span>
      )}
    </span>
  );
}

// W9: shown only when the current version was edited by hand.
export function RegenerateConfirm({
  card,
  pending,
  onConfirm,
  onCancel,
}: Pick<CardProps, 'card'> & {
  pending: PendingRegenerate;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const template = pending.templateName ?? card.template?.name ?? 'the same template';
  return (
    <div role="dialog" aria-label="Regenerate this summary?" className="panel mt-2 grid gap-2 p-3">
      <h3 className="font-bold">Regenerate this summary?</h3>
      <p className="text-meta text-ink-muted">
        {card.editedLabel}. Regenerating writes a new one from the transcript.
      </p>
      <p className="text-meta">
        Template: <strong>{template}</strong>
      </p>
      <p className="text-meta text-ink-muted">
        Your edits are kept. Your version stays in History. You can go back to it at any time.
      </p>
      <div className="flex gap-2">
        <button type="button" className="btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="btn-signal" onClick={onConfirm}>
          Regenerate
        </button>
      </div>
    </div>
  );
}
