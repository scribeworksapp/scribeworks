import { useEffect, useRef, useState } from 'react';
import { transcriptionApi } from '../../api/transcription';
import type { TranscriptionStatus } from '../../api/recordingsTypes';
import { ServerIcon } from '../../components/icons';
import { useLiveEvent } from '../../realtime/hooks';
import { retryErrorText } from './retryErrors';

type Props = {
  recordingId: string;
  transcription: TranscriptionStatus;
  // Re-reads the page: after a retry, and when the server says its transcriptions changed.
  onChanged: () => void;
};

const SKELETON_WIDTHS = [92, 68, 86, 42, 94, 78, 70, 88];

// Stands in for the transcript while the server has not produced the lines: waiting for the audio, queued, running or
// failed. Every label and percent is the server's; a state this page does not know reads as waiting.
export function ServerTranscriptionStatus({ recordingId, transcription, onChanged }: Props) {
  const [answer, setAnswer] = useState<TranscriptionStatus | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const root = useRef<HTMLElement>(null);
  const answered = useRef(false);

  useLiveEvent((e) => {
    if (e.type === 'transcriptionChanged') onChanged();
  });

  // The retry's answer stands until the page reads something other than the failure it started from. A read that was
  // already on its way when the button was pressed brings that failure back, and must not undo the answer.
  if (answer !== null && transcription.state !== 'failed') setAnswer(null);
  const shown = answer ?? transcription;

  // The button that was pressed is gone once the answer arrives: focus goes to the status instead of the page's top.
  useEffect(() => {
    if (answer !== null && !answered.current && document.activeElement === document.body)
      root.current?.focus();
    answered.current = answer !== null;
  }, [answer]);

  const retry = () => {
    setRetrying(true);
    setError(null);
    transcriptionApi.transcribeOnServer(recordingId, { model: null }).then(
      (next) => {
        setRetrying(false);
        setAnswer(next);
        onChanged();
      },
      (e: unknown) => {
        setRetrying(false);
        setError(retryErrorText(e));
      },
    );
  };

  const failed = shown.state === 'failed';
  const running = shown.state === 'running';
  const waitText = shown.statusLabel ?? 'Waiting for the server.';
  const failedText = shown.errorLabel ?? 'The server could not transcribe this recording.';
  const text = failed
    ? failedText
    : running
      ? (shown.statusLabel ?? 'Transcribing on the server')
      : waitText;
  // Announced when the state changes; the percent and the place in line change too often to read out.
  const announced = failed
    ? failedText
    : running
      ? 'Transcribing on the server.'
      : 'Waiting for the server.';

  return (
    <section
      ref={root}
      tabIndex={-1}
      aria-label="Run on the server"
      data-testid="server-transcription-status"
      className="panel grid gap-3 p-4 outline-none"
    >
      <p role="status" className="sr-only">
        {announced}
      </p>
      <div
        className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl px-4 py-3 text-sm ${
          failed
            ? 'bg-danger-soft text-danger'
            : running
              ? 'bg-info-soft text-info'
              : 'bg-wait-soft text-wait'
        }`}
      >
        <span className="inline-flex min-w-0 items-center gap-2">
          {running && <ServerIcon size={16} className="flex-none" />}
          <span data-testid="server-status-text">{text}</span>
        </span>
        {running && (
          <span
            role="progressbar"
            aria-label="Transcribing on the server"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={shown.progressPct ?? undefined}
            className="block h-1.5 w-40 max-w-full overflow-hidden rounded-full bg-edge"
          >
            <span
              className="block h-full bg-info"
              style={{ width: `${shown.progressPct ?? 0}%` }}
            />
          </span>
        )}
        {failed && shown.canRetry && (
          <button type="button" className="btn-ghost" disabled={retrying} onClick={retry}>
            {retrying ? 'Trying again…' : 'Try again'}
          </button>
        )}
      </div>
      {failed && error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
      {shown.modelNote && <p className="text-meta text-ink-muted">{shown.modelNote}</p>}
      {failed ? (
        <p className="text-meta text-ink-muted">
          {shown.canRetry
            ? 'You can also transcribe it on your phone.'
            : 'The owner can also transcribe it on their phone.'}
        </p>
      ) : (
        <div aria-hidden="true" className="grid gap-3">
          {SKELETON_WIDTHS.map((w, i) => (
            <div key={i} className="h-3 rounded-full bg-edge" style={{ width: `${w}%` }} />
          ))}
        </div>
      )}
    </section>
  );
}
