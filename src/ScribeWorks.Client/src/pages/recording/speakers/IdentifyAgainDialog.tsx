import { useId, useRef, useState } from 'react';
import { ApiError } from '../../../api/client';
import { identify } from '../../../api/speakers';
import { useSpeakerActions } from './SpeakerActions';
import { useModal } from './useModal';

// The words for each way a speakers command can fail (K3).
export function identifyErrorText(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.message === 'speakers_busy')
      return 'Speakers are already being identified for this recording. Try again when it has finished.';
    if (error.message === 'needs_audio')
      return 'The server does not have this recording’s audio, so it can’t find speakers.';
  }
  return 'Couldn’t start identifying speakers. Try again.';
}

const counts = [2, 3, 4, 5, 6, 7, 8, 9, 10];

// S15: asks before touching your fixes, and how many people spoke when detection was off.
export function IdentifyAgainDialog({
  initialExpected,
  onClose,
}: {
  initialExpected: number | null;
  onClose: () => void;
}) {
  const { recording, apply } = useSpeakerActions();
  const onPhone = recording.speakers.source === 'phone';
  const [keepFixes, setKeepFixes] = useState(true);
  const [expected, setExpected] = useState<number | null>(
    initialExpected ?? (onPhone ? recording.speakers.peopleCount : null),
  );
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const titleId = useId();
  const dialog = useRef<HTMLDivElement>(null);
  useModal(dialog, onClose, 'input[type="radio"]:checked', { trap: false });
  const fixes = recording.speakers.fixesLabel;

  const found = recording.speakers.peopleCount;
  const options =
    onPhone && found !== null && !counts.includes(found)
      ? [...counts, found].sort((a, b) => a - b)
      : counts;

  const submit = async () => {
    setSending(true);
    setError(null);
    try {
      apply(await identify(recording.id, keepFixes, expected));
      onClose();
    } catch (failure) {
      setError(identifyErrorText(failure));
      setSending(false);
    }
  };

  return (
    <div ref={dialog} role="dialog" aria-labelledby={titleId} className="panel mt-3 grid gap-3 p-4">
      <h3 id={titleId} className="text-base font-bold text-ink">
        {onPhone ? 'Identify speakers again on your server' : 'Identify speakers again?'}
      </h3>
      {onPhone && (
        <p className="text-meta text-ink-muted">
          Your server listens to the uploaded audio and finds the speakers again. The phone’s result
          is replaced. The transcript text doesn’t change.
        </p>
      )}
      {fixes && <p className="text-meta text-ink-muted">{fixes}</p>}
      <fieldset className="grid gap-2 text-sm text-ink">
        <legend className="sr-only">What happens to your fixes</legend>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="fixes"
            checked={keepFixes}
            onChange={() => setKeepFixes(true)}
          />
          Keep my names and fixes
        </label>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="fixes"
            checked={!keepFixes}
            onChange={() => setKeepFixes(false)}
          />
          Start over
        </label>
      </fieldset>
      <label className="flex items-center justify-between gap-2 text-sm text-ink">
        {onPhone ? 'People' : 'Expected speakers'}
        <select
          className="rounded-lg border border-edge bg-panel px-2 py-1"
          value={expected === null ? '' : String(expected)}
          onChange={(event) =>
            setExpected(event.target.value === '' ? null : Number(event.target.value))
          }
        >
          <option value="">Detect</option>
          {options.map((count) => (
            <option key={count} value={count}>
              {onPhone && count === recording.speakers.peopleCount
                ? `${count} (what the phone found)`
                : count}
            </option>
          ))}
        </select>
      </label>
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          className="btn-signal"
          disabled={sending}
          onClick={() => void submit()}
        >
          Identify speakers
        </button>
        <button type="button" className="btn-ghost" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}
