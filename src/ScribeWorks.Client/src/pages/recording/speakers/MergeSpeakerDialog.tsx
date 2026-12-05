import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { ApiError } from '../../../api/client';
import { merge } from '../../../api/speakers';
import { useSpeakerActions } from './SpeakerActions';
import { SpeakerAvatar } from './SpeakerAvatar';
import { testIds } from './testIds';

// The words for each way a merge can fail (K3).
export function mergeErrorText(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.message === 'speakers_busy')
      return 'Speakers are being identified for this recording. Try again when it has finished.';
    if (error.message === 'invalid_request')
      return 'These two speakers can’t be merged. Pick another speaker, or close this and try again.';
  }
  return 'Couldn’t merge these speakers. Try again.';
}

// "11:40" or "1:02:03" in seconds; a label in any other shape counts as 0.
function secondsOf(label: string): number {
  const parts = label.split(':').map(Number);
  if (parts.length < 2 || parts.length > 3 || parts.some((part) => !Number.isFinite(part)))
    return 0;
  return parts.reduce((total, part) => total * 60 + part, 0);
}

function labelOf(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
    : `${minutes}:${seconds}`;
}

const focusable = 'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

// W8: play a sample, pick who it really is, read what will move, merge. The undo is UndoMergeToast's.
export function MergeSpeakerDialog({
  speakerId,
  onClose,
}: {
  speakerId: string;
  onClose: () => void;
}) {
  const { recording, apply, merged, playClip } = useSpeakerActions();
  const rows = recording.speakers.rows;
  const source = rows.find((row) => row.id === speakerId);
  const targets = rows.filter((row) => row.id !== speakerId);
  const [targetId, setTargetId] = useState<string | null>(targets[0]?.id ?? null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const titleId = useId();
  const dialog = useRef<HTMLDivElement>(null);

  // Focus moves in, and goes back to whatever opened the dialog when it closes.
  useEffect(() => {
    const opener = document.activeElement;
    dialog.current?.querySelector<HTMLElement>('input[type="radio"]:checked, button')?.focus();
    return () => {
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  const target = targets.find((row) => row.id === targetId) ?? null;
  if (!source) return null;
  const sample = recording.audioUrl !== null ? source.samples[0] : undefined;

  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const items = Array.from(dialog.current?.querySelectorAll<HTMLElement>(focusable) ?? []);
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const submit = async () => {
    if (!target) return;
    setSending(true);
    setError(null);
    try {
      apply(await merge(recording.id, source.id, target.id));
      merged(source.id);
      onClose();
    } catch (failure) {
      setError(mergeErrorText(failure));
      setSending(false);
    }
  };

  return (
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid={testIds.mergeDialog}
      data-speaker-id={speakerId}
      className="panel mt-3 grid gap-3 p-4"
      onKeyDown={keys}
    >
      <h3 id={titleId} className="text-base font-bold text-ink">
        Merge {source.label} into…
      </h3>
      <p className="text-meta text-ink-muted">
        Use this when one person was split in two, for example after they moved closer to the
        recorder. All of {source.label}’s lines move, and {source.label} goes away.
      </p>
      {sample && (
        <div className="flex items-center gap-3 rounded-lg border border-edge p-2 text-sm text-ink">
          <button
            type="button"
            className="btn-ghost"
            aria-label={`Play a sample of ${source.label}`}
            onClick={() => playClip(sample.startMs, sample.endMs)}
          >
            ▶
          </button>
          <span>
            “{sample.text}”
            <span className="block text-meta text-ink-muted">
              {source.label} · sample 1 of {source.samples.length}
            </span>
          </span>
        </div>
      )}
      <fieldset className="grid gap-1 text-sm text-ink">
        <legend className="sr-only">Who {source.label} really is</legend>
        {targets.map((row) => (
          <label key={row.id} className="flex items-center gap-2">
            <input
              type="radio"
              name="merge-target"
              checked={row.id === targetId}
              onChange={() => setTargetId(row.id)}
            />
            <SpeakerAvatar row={row} size="md" />
            <span className={row.name === null ? 'italic' : 'font-semibold'}>{row.label}</span>
            <span className="ml-auto text-meta text-ink-muted">{row.talkLabel}</span>
          </label>
        ))}
      </fieldset>
      {target && (
        <div
          data-testid={testIds.mergePreview}
          className="rounded-lg border border-edge p-2 text-sm"
        >
          <p className="text-ink">
            <strong>
              {source.lines} {source.lines === 1 ? 'line' : 'lines'} · {source.talkLabel}
            </strong>{' '}
            move to {target.label}.
          </p>
          <p className="text-ink-muted">
            {target.label}’s talk time becomes{' '}
            {labelOf(secondsOf(target.talkLabel) + secondsOf(source.talkLabel))}.
          </p>
        </div>
      )}
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
      <div className="flex items-center gap-2">
        <span className="mr-auto text-meta text-ink-muted">You can undo this for 10 seconds.</span>
        <button type="button" className="btn-ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="btn-signal"
          disabled={sending || !target}
          onClick={() => void submit()}
        >
          {target ? `Merge into ${target.label}` : 'Merge'}
        </button>
      </div>
    </div>
  );
}
