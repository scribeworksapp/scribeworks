import { useEffect, useState } from 'react';
import { aiApi } from '../../../api/ai';
import type { RecordingAiView } from '../../../api/aiTypes';

// What ran on this recording. TODO: replaced by the real card (per task model, tokens, cost, total).
export function AiCard({ recordingId }: { recordingId: string }) {
  const [view, setView] = useState<RecordingAiView | null>(null);
  useEffect(() => {
    let live = true;
    aiApi
      .recording(recordingId)
      .then((next) => live && setView(next))
      .catch(() => live && setView(null));
    return () => {
      live = false;
    };
  }, [recordingId]);
  return (
    <section aria-label="AI" data-testid="ai-card" className="panel p-4">
      <h2 className="text-xs font-bold tracking-widest text-ink-muted uppercase">AI</h2>
      {view?.tasks.map((task) => (
        <p key={task.task} className="text-sm">
          {task.label}: {task.modelLabel}
        </p>
      ))}
    </section>
  );
}
