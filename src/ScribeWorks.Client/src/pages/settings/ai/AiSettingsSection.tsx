import { useCallback, useEffect, useState } from 'react';
import { aiApi } from '../../../api/ai';
import type {
  AiSettingsView,
  AiTask,
  ModelRefView,
  ProviderView,
  TaskModelView,
} from '../../../api/aiTypes';
import type { SectionProps } from '../../SettingsPage';
import { AddProviderDialog } from './AddProviderDialog';
import { ModelPicker } from './ModelPicker';
import { aiErrorText } from './section/aiErrors';
import { PrivacySwitch } from './section/PrivacySwitch';
import { ProviderNotices } from './section/ProviderNotices';
import { ProvidersTable } from './section/ProvidersTable';
import { TasksTable } from './section/TasksTable';
import { WherePill } from './section/WherePill';

type Picking = { task: AiTask; mode: 'task' | 'fallback' };
type Adding = { providerId?: string };

const CARD = 'panel p-4 flex flex-col gap-3';

// Settings > AI (W6 for admins, the read-only W12 for everyone else). Every label comes from the server.
export function AiSettingsSection(props: SectionProps) {
  void props;
  const [view, setView] = useState<AiSettingsView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState<Picking | null>(null);
  const [adding, setAdding] = useState<Adding | null>(null);

  const load = useCallback(() => {
    aiApi.settings().then(setView, (e: unknown) => setError(aiErrorText(e)));
  }, []);
  useEffect(load, [load]);

  const run = (action: Promise<AiSettingsView | unknown>, reload: boolean) => {
    setError(null);
    action.then(
      (next) => (reload ? load() : setView(next as AiSettingsView)),
      (e: unknown) => setError(aiErrorText(e)),
    );
  };

  if (view === null)
    return (
      <section data-testid="ai-settings" aria-label="AI">
        <h2 className="text-lg font-bold">AI</h2>
        {error ? <p role="alert">{error}</p> : <p className="text-meta">Loading…</p>}
      </section>
    );

  const isAdmin = view.isAdmin;
  const taskOf = (task: AiTask): TaskModelView | undefined =>
    view.tasks.find((t) => t.task === task);

  const pick = (model: ModelRefView) => {
    if (picking === null) return;
    const current = taskOf(picking.task);
    const keepModel = current && !current.usesDefault ? current.model : null;
    const keepFallback = current && !current.usesDefault ? current.fallback : null;
    const request =
      picking.mode === 'task'
        ? { model, fallback: keepFallback }
        : {
            model: picking.task === 'default' ? (current?.model ?? null) : keepModel,
            fallback: model,
          };
    const task = picking.task;
    setPicking(null);
    run(aiApi.setTask(task, request), false);
  };

  const remove = (provider: ProviderView) => run(aiApi.removeProvider(provider.id), true);

  return (
    <section data-testid="ai-settings" aria-label="AI" className="flex flex-col gap-4">
      <h2 className="text-lg font-bold">AI</h2>
      {error ? (
        <p role="alert" data-testid="ai-error" className="rounded bg-danger-soft p-3 text-danger">
          {error}
        </p>
      ) : null}

      <div className={CARD} data-testid="ai-privacy-note">
        <ul className="flex flex-wrap gap-x-6 gap-y-1" data-testid="ai-privacy-tasks">
          {view.tasks
            .filter((t) => t.task !== 'default' && t.model !== null && t.where !== null)
            .map((t) => (
              <li key={t.task} className="flex items-center gap-2">
                {t.taskLabel} &rsaquo; {t.modelLabel} on {t.providerName}
                <WherePill where={t.where!} />
              </li>
            ))}
        </ul>
        <p>{view.privacyNote}</p>
        {isAdmin ? null : (
          <p className="text-meta text-ink-muted">Only an admin can change these.</p>
        )}
      </div>

      {view.notSetUp ? (
        <div className={CARD} data-testid="ai-not-set-up">
          <p className="font-bold">Not set up</p>
          <p>
            {isAdmin
              ? (view.notSetUpNote ?? 'Add a provider to turn on summaries and clean-up.')
              : "Summaries aren't set up on this server."}
          </p>
        </div>
      ) : null}

      {isAdmin ? (
        <div className={CARD}>
          <div className="flex items-center justify-between">
            <h3 className="font-bold">Providers</h3>
            <button
              type="button"
              className="btn-signal"
              data-testid="ai-add-provider"
              onClick={() => setAdding({})}
            >
              Add provider
            </button>
          </div>
          <p className="text-meta text-ink-muted">
            Where models come from. A provider can be OpenRouter, a server on your network, or any
            OpenAI-compatible URL.
          </p>
          <ProviderNotices providers={view.providers} />
          {view.providers.length > 0 ? (
            <ProvidersTable
              providers={view.providers}
              onEdit={(p) => setAdding({ providerId: p.id })}
              onRemove={remove}
            />
          ) : null}
        </div>
      ) : null}

      {view.notSetUp && !isAdmin ? null : (
        <div className={CARD}>
          <h3 className="font-bold">Models for each task</h3>
          <p className="text-meta text-ink-muted">
            The default model runs every task you don&apos;t set. &quot;≈ per hour&quot; is the cost
            of one recorded hour at the provider&apos;s price.
          </p>
          <TasksTable
            tasks={view.tasks}
            canEdit={isAdmin}
            onPick={(task, mode) => setPicking({ task, mode })}
          />
        </div>
      )}

      {isAdmin ? (
        <div className={CARD}>
          <PrivacySwitch
            on={view.denyDataCollection}
            note={view.denyDataCollectionNote}
            disabled={false}
            onChange={(next) => run(aiApi.setPrivacy({ denyDataCollection: next }), false)}
          />
        </div>
      ) : null}

      {picking ? (
        <ModelPicker
          task={picking.task}
          mode={picking.mode}
          onPick={pick}
          onClose={() => setPicking(null)}
        />
      ) : null}
      {adding ? (
        <AddProviderDialog
          providerId={adding.providerId}
          onSaved={() => {
            setAdding(null);
            load();
          }}
          onClose={() => setAdding(null)}
        />
      ) : null}
    </section>
  );
}
