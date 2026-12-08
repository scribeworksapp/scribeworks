import type { AiTask, TaskModelView } from '../../../../api/aiTypes';
import { WherePill } from './WherePill';

const TH = 'px-3 py-2 text-left text-xs font-bold uppercase text-ink-muted';
const TD = 'px-3 py-2.5';

export function TasksTable({
  tasks,
  canEdit,
  onPick,
}: {
  tasks: TaskModelView[];
  canEdit: boolean;
  onPick: (task: AiTask, mode: 'task' | 'fallback') => void;
}) {
  return (
    <table className="w-full" data-testid="ai-tasks">
      <thead>
        <tr>
          <th className={TH}>Task</th>
          <th className={TH}>Model</th>
          <th className={TH}>Where</th>
          <th className={TH}>If it fails</th>
          <th className={TH}>≈ per hour</th>
          {canEdit ? (
            <th className={TH}>
              <span className="sr-only">Actions</span>
            </th>
          ) : null}
        </tr>
      </thead>
      <tbody>
        {tasks.map((t) => (
          <tr key={t.task} data-testid={`ai-task-${t.task}`} className="border-t border-edge">
            <td className={`${TD} font-bold`}>{t.taskLabel}</td>
            <td className={TD}>
              {t.model === null ? (
                <span className="italic text-ink-muted">{t.note ?? 'No model'}</span>
              ) : (
                <>
                  <span className={t.usesDefault ? 'italic text-ink-muted' : 'font-bold'}>
                    {t.usesDefault ? 'Uses the default' : t.modelLabel}
                  </span>
                  {t.usesDefault ? null : (
                    <span className="text-ink-muted"> · {t.providerName}</span>
                  )}
                </>
              )}
            </td>
            <td className={TD}>{t.where ? <WherePill where={t.where} /> : null}</td>
            <td className={TD}>
              {t.fallback === null ? (
                <span className="text-ink-muted">None</span>
              ) : t.usesDefault ? (
                <span className="italic text-ink-muted">Default&apos;s fallback</span>
              ) : (
                <>
                  {t.fallbackLabel}
                  <span className="text-ink-muted"> · {t.fallbackProviderName}</span>
                </>
              )}
              {t.note && t.model !== null && !t.usesDefault ? (
                <span className="block text-meta text-ink-muted">{t.note}</span>
              ) : null}
            </td>
            <td className={`${TD} font-mono text-meta`}>{t.perHourLabel}</td>
            {canEdit ? (
              <td className={`${TD} whitespace-nowrap text-right`}>
                {t.locked ? (
                  <span className="text-meta text-ink-muted">Set by the server</span>
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn-ghost"
                      data-testid={`ai-task-${t.task}-model`}
                      onClick={() => onPick(t.task, 'task')}
                    >
                      {t.usesDefault || t.model === null ? 'Set' : 'Change'}
                    </button>
                    <button
                      type="button"
                      className="btn-ghost"
                      data-testid={`ai-task-${t.task}-fallback`}
                      onClick={() => onPick(t.task, 'fallback')}
                    >
                      {t.usesDefault || t.fallback === null ? 'Set fallback' : 'Change fallback'}
                    </button>
                  </>
                )}
              </td>
            ) : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
