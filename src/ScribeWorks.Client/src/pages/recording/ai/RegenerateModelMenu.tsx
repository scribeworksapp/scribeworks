import { useEffect, useState } from 'react';
import { aiApi } from '../../../api/ai';
import type { ModelRefView, RegenerateOptionView } from '../../../api/aiTypes';

// The models Regenerate can use. TODO: replaced by the real menu (cost, local first, Pick another model).
export function RegenerateModelMenu({
  recordingId,
  onRegenerate,
}: {
  recordingId: string;
  onRegenerate: (model?: ModelRefView) => void;
}) {
  const [options, setOptions] = useState<RegenerateOptionView[]>([]);
  useEffect(() => {
    let live = true;
    aiApi
      .recording(recordingId)
      .then((view) => live && setOptions(view.regenerate.options))
      .catch(() => live && setOptions([]));
    return () => {
      live = false;
    };
  }, [recordingId]);
  return (
    <span data-testid="regenerate-menu" className="inline-flex gap-1">
      {options.map((option) => (
        <button
          key={`${option.model.providerId}:${option.model.modelId}`}
          type="button"
          className="btn-ghost"
          data-testid={`regenerate-option-${option.model.providerId}:${option.model.modelId}`}
          onClick={() => onRegenerate(option.model)}
        >
          {option.label}
        </button>
      ))}
    </span>
  );
}
