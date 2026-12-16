import { LockIcon } from '../../../components/icons';
import { CopyButton } from './CopyButton';
import { EditButton } from './EditButton';
import { HistoryButton } from './HistoryButton';
import { RegenerateButton, RegenerateConfirm } from './RegenerateButton';
import { summaryTestIds } from './testIds';
import { TemplatePicker } from './TemplatePicker';
import type { CardProps, SummaryMode } from './types';
import { useRegenerate } from './useRegenerate';

// The card header: template, made or edited label, and the actions (W6-W9).
export function SummaryHeader({
  card,
  onCard,
  recordingId,
  onMode,
  pickerOpen,
  onPickerOpen,
  readOnly = false,
}: CardProps & {
  recordingId: string;
  onMode: (mode: SummaryMode) => void;
  pickerOpen: boolean;
  onPickerOpen: (open: boolean) => void;
  readOnly?: boolean;
}) {
  const regenerate = useRegenerate(recordingId, { card, onCard });
  const stamp = card.editedLabel ?? card.madeLabel;
  return (
    <div data-testid={summaryTestIds.header}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-bold">Summary</h2>
        {readOnly ? (
          card.template !== null && <span className="text-meta">{card.template.label}</span>
        ) : (
          <TemplatePicker
            card={card}
            open={pickerOpen}
            onOpen={onPickerOpen}
            onPick={(id, name) => regenerate.request(id, name)}
          />
        )}
        {stamp !== null && <span className="text-meta text-ink-muted">{stamp}</span>}
        {readOnly && (
          <span className="inline-flex items-center gap-1 text-meta text-ink-muted">
            <LockIcon aria-hidden="true" size={14} />
            Read only
          </span>
        )}
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <CopyButton card={card} onCard={onCard} />
          {!readOnly && (
            <>
              <EditButton card={card} onMode={onMode} />
              <RegenerateButton
                card={card}
                recordingId={recordingId}
                busy={regenerate.busy}
                onRegenerate={(model) => regenerate.request(null, null, model)}
              />
              <HistoryButton card={card} onMode={onMode} />
            </>
          )}
        </span>
      </div>
      {card.state === 'ready' && card.transcriptChanged && !readOnly && (
        <div
          data-testid={summaryTestIds.transcriptChanged}
          className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-panel bg-info-soft p-3 text-meta text-info"
        >
          <span>You corrected the transcript after this summary was made.</span>
          <button
            type="button"
            className="btn-ghost"
            disabled={regenerate.busy || card.regenerating !== null}
            onClick={() => regenerate.request(null, null)}
          >
            Regenerate
          </button>
        </div>
      )}
      {regenerate.pending !== null && (
        <RegenerateConfirm
          card={card}
          pending={regenerate.pending}
          onChoose={regenerate.choose}
          onConfirm={() => void regenerate.confirm()}
          onCancel={regenerate.cancel}
        />
      )}
      {regenerate.problem !== null && (
        <p role="alert" className="mt-1 text-meta text-danger">
          {regenerate.problem}
        </p>
      )}
    </div>
  );
}
