import { useEffect, useState } from 'react';
import { aiApi } from '../../../api/ai';
import type { AiTask, ModelRefView, PickerView } from '../../../api/aiTypes';

const key = (ref: ModelRefView) => `${ref.providerId}:${ref.modelId}`;

// The model picker. TODO: replaced by the real picker; keeps its props and the picker-row and picker-use hooks.
export function ModelPicker({
  task,
  mode,
  recordingId,
  onPick,
  onClose,
}: {
  task: AiTask;
  mode: 'task' | 'fallback' | 'regenerate';
  recordingId?: string;
  onPick: (model: ModelRefView) => void;
  onClose: () => void;
}) {
  void mode;
  void recordingId;
  const [view, setView] = useState<PickerView | null>(null);
  const [selected, setSelected] = useState<ModelRefView | null>(null);
  useEffect(() => {
    let live = true;
    aiApi
      .models({ task })
      .then((next) => live && setView(next))
      .catch(() => live && setView(null));
    return () => {
      live = false;
    };
  }, [task]);
  const rows = view?.groups.flatMap((group) => group.rows) ?? [];
  return (
    <div role="dialog" aria-label="Pick a model" data-testid="model-picker" className="panel p-4">
      <h3 className="font-bold">{view?.title ?? 'Pick a model'}</h3>
      <ul>
        {rows.map((row) => (
          <li key={key(row.ref)}>
            <button
              type="button"
              data-testid={`picker-row-${key(row.ref)}`}
              aria-pressed={selected !== null && key(selected) === key(row.ref)}
              onClick={() => setSelected(row.ref)}
            >
              {row.name}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="btn-ghost" onClick={onClose}>
        Cancel
      </button>
      <button
        type="button"
        className="btn-signal"
        data-testid="picker-use"
        disabled={selected === null}
        onClick={() => selected !== null && onPick(selected)}
      >
        Use this model
      </button>
    </div>
  );
}
