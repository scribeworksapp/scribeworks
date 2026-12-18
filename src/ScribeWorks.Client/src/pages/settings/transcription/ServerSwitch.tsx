import { useState } from 'react';
import { transcriptionApi } from '../../../api/transcription';
import type { TranscriptionAdminView } from '../../../api/transcriptionTypes';
import { transcriptionErrorText } from './transcriptionErrors';

type Props = { view: TranscriptionAdminView; onUpdated: (view: TranscriptionAdminView) => void };

// W1: the server-wide switch. The page shows the new state only after the server has answered.
export function ServerSwitch({ view, onUpdated }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = () => {
    setBusy(true);
    setError(null);
    transcriptionApi.setEnabled({ enabled: !view.enabled }).then(
      (next) => {
        setBusy(false);
        onUpdated(next);
      },
      (e: unknown) => {
        setBusy(false);
        setError(transcriptionErrorText(e));
      },
    );
  };

  return (
    <div className="panel grid gap-2 p-4" data-testid="transcription-switch-card">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h3 id="server-transcription-label" className="text-base font-bold text-ink">
            Server transcription
          </h3>
          <p id="server-transcription-note" className="text-meta text-ink-muted">
            {busy ? 'Saving…' : view.enabledNote}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={view.enabled}
          aria-labelledby="server-transcription-label"
          aria-describedby="server-transcription-note"
          aria-busy={busy}
          disabled={busy}
          data-testid="transcription-switch"
          onClick={toggle}
          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal disabled:cursor-not-allowed disabled:opacity-45 ${
            view.enabled ? 'bg-ok' : 'bg-edge-strong'
          }`}
        >
          <span
            aria-hidden="true"
            className={`absolute top-0.5 size-5 rounded-full bg-white transition-all ${
              view.enabled ? 'left-[22px]' : 'left-0.5'
            }`}
          />
        </button>
      </div>
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
