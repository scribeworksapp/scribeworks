import { useState } from 'react';
import type { ModelRefView } from '../../../api/aiTypes';
import { RotateIcon } from '../../../components/icons';
import { RegenerateModelMenu } from '../ai/RegenerateModelMenu';
import { TemplatePicker } from './TemplatePicker';
import { summaryTestIds } from './testIds';
import type { CardProps } from './types';
import type { PendingRegenerate } from './useRegenerate';

// Regenerate with the current template. The confirm step comes from useRegenerate, only over hand edits.
export function RegenerateButton({
  card,
  recordingId,
  busy,
  onRegenerate,
}: Pick<CardProps, 'card'> & {
  recordingId: string;
  busy: boolean;
  onRegenerate: (model?: ModelRefView) => void;
}) {
  if (card.state !== 'ready') return <span data-testid={summaryTestIds.regenerateButton} />;
  return (
    <span className="inline-flex items-center gap-2" data-testid={summaryTestIds.regenerateButton}>
      <button
        type="button"
        className="btn-ghost"
        disabled={busy || card.regenerating !== null}
        onClick={() => onRegenerate()}
      >
        Regenerate
      </button>
      <RegenerateModelMenu recordingId={recordingId} onRegenerate={onRegenerate} />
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
  onChoose,
  onConfirm,
  onCancel,
}: Pick<CardProps, 'card'> & {
  pending: PendingRegenerate;
  onChoose: (templateId: string, templateName: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  return (
    <div role="dialog" aria-label="Regenerate this summary?" className="panel mt-3 grid gap-3 p-4">
      <h3 className="text-lg font-bold">Regenerate this summary?</h3>
      <p className="text-meta text-ink-muted">
        {card.editedLabel}. Regenerating writes a new one from the transcript.
      </p>
      <div className="flex items-center gap-2 text-meta text-ink-muted">
        Template
        <TemplatePicker
          card={card}
          open={pickerOpen}
          onOpen={setPickerOpen}
          onPick={onChoose}
          inConfirm
          selected={{
            id: pending.templateId ?? card.template?.id ?? null,
            name: pending.templateName,
          }}
        />
      </div>
      <div className="rounded-lg border border-edge bg-panel p-3">
        <p className="font-bold">Your edits are kept</p>
        <p className="text-meta text-ink-muted">
          Your version stays in History. You can go back to it at any time.
        </p>
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="btn-signal inline-flex items-center gap-2"
          onClick={onConfirm}
        >
          <RotateIcon aria-hidden="true" size={16} />
          Regenerate
        </button>
      </div>
    </div>
  );
}
