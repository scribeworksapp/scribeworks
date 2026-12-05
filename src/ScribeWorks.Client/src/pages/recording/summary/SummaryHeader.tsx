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
}: CardProps & {
  recordingId: string;
  onMode: (mode: SummaryMode) => void;
  pickerOpen: boolean;
  onPickerOpen: (open: boolean) => void;
}) {
  const regenerate = useRegenerate(recordingId, { card, onCard });
  const stamp = card.editedLabel ?? card.madeLabel;
  return (
    <div data-testid={summaryTestIds.header}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-bold">Summary</h2>
        <TemplatePicker
          card={card}
          open={pickerOpen}
          onOpen={onPickerOpen}
          onPick={(id, name) => regenerate.request(id, name)}
        />
        {stamp !== null && <span className="text-meta text-ink-muted">{stamp}</span>}
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <CopyButton card={card} onCard={onCard} />
          <EditButton card={card} onMode={onMode} />
          <RegenerateButton
            card={card}
            busy={regenerate.busy}
            onRegenerate={() => regenerate.request(null, null)}
          />
          <HistoryButton card={card} onMode={onMode} />
        </span>
      </div>
      {regenerate.pending !== null && (
        <RegenerateConfirm
          card={card}
          pending={regenerate.pending}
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
