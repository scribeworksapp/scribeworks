import { useEffect, useState } from 'react';
import { aiApi } from '../../../api/ai';

// "Made by <model>" under the summary header. TODO: replaced by the real line (model, fallback note).
export function MadeByLine({ recordingId }: { recordingId: string }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    aiApi
      .recording(recordingId)
      .then((view) => {
        const summary = view.tasks.find((task) => task.task === 'summary');
        if (live) setText(summary ? `${summary.modelLabel} · ${summary.providerName}` : null);
      })
      .catch(() => live && setText(null));
    return () => {
      live = false;
    };
  }, [recordingId]);
  return (
    <p data-testid="made-by" className="px-3 pt-2 text-meta text-ink-muted">
      {text}
    </p>
  );
}
