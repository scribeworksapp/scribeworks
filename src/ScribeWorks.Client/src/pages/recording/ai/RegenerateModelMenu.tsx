import { useState } from 'react';
import { useRecordingAi } from './useRecordingAi';
import type { ModelRefView } from '../../../api/aiTypes';
import { ModelPicker } from '../../settings/ai/ModelPicker';

// W13: the models Regenerate can use, each with its cost. Only admins may open the full picker (D13).
export function RegenerateModelMenu({
  recordingId,
  onRegenerate,
}: {
  recordingId: string;
  onRegenerate: (model?: ModelRefView) => void;
}) {
  const view = useRecordingAi(recordingId);
  const [picking, setPicking] = useState(false);
  return (
    <span data-testid="regenerate-menu" className="inline-flex flex-wrap items-start gap-1">
      {view?.regenerate.options.map((option) => (
        <button
          key={`${option.model.providerId}:${option.model.modelId}`}
          type="button"
          className="btn-ghost grid text-left"
          data-testid={`regenerate-option-${option.model.providerId}:${option.model.modelId}`}
          onClick={() => onRegenerate(option.model)}
        >
          <span>{option.label}</span>
          <span className="text-meta text-ink-muted">{option.subLabel}</span>
        </button>
      ))}
      {view?.regenerate.canPick && (
        <button
          type="button"
          className="btn-ghost grid text-left"
          data-testid="regenerate-pick"
          onClick={() => setPicking(true)}
        >
          <span>Pick another model…</span>
          <span className="text-meta text-ink-muted">Opens the model picker</span>
        </button>
      )}
      {picking && (
        <ModelPicker
          task="summary"
          mode="regenerate"
          recordingId={recordingId}
          onPick={(model) => {
            setPicking(false);
            onRegenerate(model);
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </span>
  );
}
