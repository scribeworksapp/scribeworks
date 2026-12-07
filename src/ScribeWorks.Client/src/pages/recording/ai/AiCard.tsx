import { WherePill } from '../../settings/ai/section/WherePill';
import { useRecordingAi } from './useRecordingAi';

// W13: what ran on this recording, per task, then the total. Renders nothing for anyone but the owner (404).
export function AiCard({ recordingId }: { recordingId: string }) {
  const view = useRecordingAi(recordingId);
  if (!view) return null;
  return (
    <section aria-label="AI" data-testid="ai-card" className="panel p-4">
      <h2 className="text-xs font-bold tracking-widest text-ink-muted uppercase">AI</h2>
      <ul className="mt-2 grid gap-3">
        {view.tasks.map((task) => (
          <li
            key={task.task}
            data-testid={`ai-card-task-${task.task}`}
            className="grid gap-0.5 border-b border-edge pb-3 last:border-b-0"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold">{task.label}</span>
              <WherePill where={task.where} />
            </div>
            <p className="text-sm text-ink-muted">
              {task.modelLabel} · {task.providerName}
            </p>
            {task.waitingFor ? (
              <p className="text-sm">Waiting for {task.waitingFor}</p>
            ) : (
              <p className="font-mono text-sm">
                {task.tokensLabel} · {task.costLabel}
              </p>
            )}
            {task.byFallback && task.fallbackNote && (
              <p className="text-meta text-ink-muted">{task.fallbackNote}</p>
            )}
            {task.splitNote && <p className="text-meta text-ink-muted">{task.splitNote}</p>}
          </li>
        ))}
      </ul>
      {view.totalLabel && (
        <p className="mt-2 flex justify-between font-bold">
          <span>Total</span>
          <span className="font-mono">{view.totalLabel}</span>
        </p>
      )}
      <p className="mt-1 text-meta text-ink-muted">{view.footnote}</p>
    </section>
  );
}
