import { useId, useRef, useState } from 'react';
import { ForkIcon, PlayIcon } from '../../../components/icons';
import { ApiError } from '../../../api/client';
import { merge } from '../../../api/speakers';
import { useSpeakerActions } from './SpeakerActions';
import { Backdrop, useModal } from './useModal';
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

  useModal(dialog, onClose, 'input[type="radio"]:checked, button');

  const target = targets.find((row) => row.id === targetId) ?? null;
  if (!source) return null;
  const sample = recording.audioUrl !== null ? source.samples[0] : undefined;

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
    <>
      <Backdrop onClose={onClose} />
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid={testIds.mergeDialog}
        data-speaker-id={speakerId}
        className="panel fixed top-1/2 left-1/2 z-50 grid max-h-[90vh] w-[min(36rem,92vw)] -translate-x-1/2 -translate-y-1/2 gap-3 overflow-y-auto p-4 shadow-xl"
      >
        <h3 id={titleId} className="flex items-center gap-2 text-base font-bold text-ink">
          <ForkIcon data-testid="merge-fork-icon" />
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
              <PlayIcon size={14} />
            </button>
            <span className="min-w-0 flex-1">
              “{sample.text}”
              <span data-testid="sample-label" className="block font-mono text-meta text-ink-muted">
                {source.label} · sample 1 of {source.samples.length}
              </span>
            </span>
            <SpeakerAvatar row={source} size="md" />
          </div>
        )}
        <fieldset className="grid gap-1 text-sm text-ink">
          <legend className="sr-only">Who {source.label} really is</legend>
          {targets.map((row) => (
            <label
              key={row.id}
              className={`flex items-center gap-2 rounded-lg px-2 py-1 ${row.id === targetId ? 'bg-signal-soft' : ''}`}
            >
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
          <span className="mr-auto text-meta text-ink-muted">
            You can undo this for 10 seconds.
          </span>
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
    </>
  );
}
