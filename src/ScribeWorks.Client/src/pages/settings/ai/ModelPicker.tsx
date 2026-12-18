import { useEffect, useRef, useState } from 'react';
import { aiApi } from '../../../api/ai';
import type { AiTask, AiWhere, ModelRefView, PickerView } from '../../../api/aiTypes';
import { PickerFilters, type ProviderOption } from './picker/PickerFilters';
import { PickerTable } from './picker/PickerTable';
import { refKey } from './picker/pickerKey';
import { TestPanel } from './picker/TestPanel';

const taskNames: Record<AiTask, string> = {
  default: 'Default',
  summary: 'Summary',
  cleanup: 'Clean-up',
  transcription: 'Transcription',
};

// W10 and S19. Only calls the picker endpoints (L4).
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
  void recordingId;
  const [view, setView] = useState<PickerView | null>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<ModelRefView | null>(null);
  const [q, setQ] = useState('');
  const [where, setWhere] = useState<AiWhere | ''>('');
  const [minContext, setMinContext] = useState('');
  const [provider, setProvider] = useState('');
  const [sort, setSort] = useState('cheapest');
  const [providers, setProviders] = useState<ProviderOption[]>([]);
  const seen = useRef(new Map<string, string>());

  useEffect(() => {
    let live = true;
    aiApi
      .models({
        task,
        q,
        where: where || undefined,
        minContext: minContext ? Number(minContext) : undefined,
        provider,
        sort,
      })
      .then((next) => {
        if (!live) return;
        setFailed(false);
        setView(next);
        for (const group of next.groups)
          for (const row of group.rows) seen.current.set(row.ref.providerId, row.provider);
        setProviders(
          [...seen.current]
            .map(([id, name]) => ({ id, name }))
            .sort((a, b) => a.name.localeCompare(b.name)),
        );
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [task, q, where, minContext, provider, sort]);

  const rows = view?.groups.flatMap((group) => group.rows) ?? [];
  const selectedRow = selected
    ? rows.find((row) => refKey(row.ref) === refKey(selected))
    : undefined;
  const name = taskNames[task];
  const useLabel = mode === 'fallback' ? `Use as ${name} fallback` : `Use for ${name}`;

  return (
    <div role="dialog" aria-label="Pick a model" data-testid="model-picker" className="panel p-4">
      <div className="flex items-baseline gap-3">
        <h3 className="font-bold">{view?.title ?? 'Pick a model'}</h3>
        {view && <span className="text-sm">{view.currentLabel}</span>}
        <button type="button" className="btn-ghost ml-auto" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>
      {failed && <p role="alert">The models could not be loaded.</p>}
      {view && (
        <>
          <PickerFilters
            counts={view.counts}
            q={q}
            where={where}
            minContext={minContext}
            provider={provider}
            sort={sort}
            providers={providers}
            onQ={setQ}
            onWhere={setWhere}
            onMinContext={setMinContext}
            onProvider={setProvider}
            onSort={setSort}
          />
          <PickerTable
            groups={view.groups}
            selected={selected}
            canTest={mode !== 'regenerate'}
            onSelect={setSelected}
            onTest={setSelected}
          />
          <p className="text-sm" data-testid="picker-showing">
            {view.showingLabel}
          </p>
          {view.hiddenCount > 0 && view.hiddenReason && (
            <p className="text-sm" data-testid="picker-hidden">
              {view.hiddenReason}
            </p>
          )}
        </>
      )}
      {mode !== 'regenerate' && selectedRow && (
        <TestPanel
          key={refKey(selectedRow.ref)}
          task={task}
          model={selectedRow.ref}
          modelName={selectedRow.name}
          taskName={name}
        />
      )}
      <div className="flex justify-end gap-2">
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
          {useLabel}
        </button>
      </div>
    </div>
  );
}
