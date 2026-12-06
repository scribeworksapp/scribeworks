import { useState } from 'react';
import { ApiError } from '../../../api/client';
import { summaryApi } from '../../../api/summary';
import { summaryTestIds } from './testIds';
import type { CardProps, SummaryMode } from './types';

// One Markdown text box (D8). Saving makes a new version marked "Edited by hand" (D4).
export function SummaryEditor({
  card,
  onCard,
  recordingId,
  onMode,
}: CardProps & { recordingId: string; onMode: (mode: SummaryMode) => void }) {
  const [text, setText] = useState(card.markdown ?? '');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setProblem(null);
    try {
      onCard(await summaryApi.edit(recordingId, text));
      onMode('view');
    } catch (error) {
      setProblem(error instanceof ApiError ? error.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-testid={summaryTestIds.editor} className="grid gap-2 p-4">
      <div className="flex items-center justify-between">
        <h3 className="font-bold">Editing the summary</h3>
        <div className="flex gap-2">
          <button type="button" className="btn-ghost" onClick={() => onMode('view')}>
            Cancel
          </button>
          <button type="button" className="btn-signal" disabled={busy} onClick={() => void save()}>
            Save
          </button>
        </div>
      </div>
      <textarea
        aria-label="Summary Markdown"
        className="min-h-80 w-full rounded-lg border border-edge-strong bg-panel p-3 font-mono text-sm text-ink"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <p className="text-meta text-ink-muted">
        Markdown. The ## headings are the sections and [mm:ss] stays a link to the transcript.
        Saving marks it Edited by hand.
      </p>
      {problem !== null && (
        <p role="alert" className="text-meta text-danger">
          {problem}
        </p>
      )}
    </div>
  );
}
