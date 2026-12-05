import { useEffect, useId, useRef, useState } from 'react';
import { ApiError } from '../../../api/client';
import type { SpeakerName } from '../../../api/recordingsTypes';
import { names as fetchNames, rename } from '../../../api/speakers';
import { NameSuggestions } from './NameSuggestions';
import { useSpeakerActions } from './SpeakerActions';
import { SpeakerAvatar } from './SpeakerAvatar';
import { testIds } from './testIds';

const maxLength = 100;

function failureText(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.message === 'speakers_busy')
      return 'Speakers are being identified for this recording. Try again when it has finished.';
    if (error.message === 'invalid_request')
      return 'That name can’t be used. Use 1 to 100 characters.';
  }
  return 'Couldn’t save the name. Try again.';
}

const focusable =
  'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

// W7: hear up to three samples of a speaker, pick a name you've used or type one, and save it.
export function NameSpeakerDialog({
  speakerId,
  onClose,
}: {
  speakerId: string;
  onClose: () => void;
}) {
  const { recording, apply, playClip, openMerge } = useSpeakerActions();
  const row = recording.speakers.rows.find((r) => r.id === speakerId);
  const [name, setName] = useState(row?.name ?? '');
  const [suggestions, setSuggestions] = useState<SpeakerName[]>([]);
  const [sample, setSample] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const titleId = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  // Focus moves in, and goes back to whatever opened the dialog.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    input.current?.focus();
    return () => opener?.focus();
  }, []);

  // Suggestions follow the typing, after a short pause. A failed lookup shows no list; the typed name still works.
  // Renaming starts on the current name, which would only suggest itself, so that asks for the full list.
  const query = name === row?.name ? '' : name.trim();
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      fetchNames(query)
        .then((result) => current && setSuggestions(result.names))
        .catch((failure: unknown) => {
          console.warn('Could not load name suggestions', failure);
          if (current) setSuggestions([]);
        });
    }, 200);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query]);

  if (!row) return null;
  const samples = row.samples.slice(0, 3);
  const shown = samples[sample] as (typeof samples)[number] | undefined;
  const trimmed = name.trim();
  const valid = trimmed.length > 0 && trimmed.length <= maxLength;
  const tooLong = trimmed.length > maxLength;

  const save = async () => {
    if (!valid || saving) return;
    setSaving(true);
    setError(null);
    try {
      apply(await rename(recording.id, speakerId, trimmed));
      onClose();
    } catch (failure) {
      setError(failureText(failure));
      setSaving(false);
    }
  };

  const keys = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab' || !dialog.current) return;
    const items = [...dialog.current.querySelectorAll<HTMLElement>(focusable)];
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

  return (
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid={testIds.nameDialog}
      data-speaker-id={speakerId}
      onKeyDown={keys}
      className="panel fixed top-1/2 left-1/2 z-50 grid w-[min(28rem,92vw)] -translate-x-1/2 -translate-y-1/2 gap-3 p-4 shadow-xl"
    >
      <div className="flex items-center gap-2">
        <SpeakerAvatar row={row} size="lg" />
        <h2 id={titleId} className="text-lg font-bold text-ink">
          {row.name ? `Rename ${row.label}` : `Who is ${row.label}?`}
        </h2>
      </div>

      {shown && (
        <div className="flex items-center gap-3 rounded-lg border border-edge p-2">
          <button
            type="button"
            aria-label="Play sample"
            className="rounded-full bg-ink px-3 py-2 text-white"
            onClick={() => playClip(shown.startMs, shown.endMs)}
          >
            ▶
          </button>
          <div className="min-w-0 flex-1">
            <p className="text-sm text-ink">“{shown.text}”</p>
            <p className="text-meta text-ink-muted">
              Sample {sample + 1} of {samples.length} ·{' '}
              {Math.round((shown.endMs - shown.startMs) / 1000)} s
            </p>
          </div>
          {samples.length > 1 && (
            <div className="flex gap-1">
              <button
                type="button"
                aria-label="Previous sample"
                disabled={sample === 0}
                onClick={() => setSample(sample - 1)}
              >
                ‹
              </button>
              <button
                type="button"
                aria-label="Next sample"
                disabled={sample === samples.length - 1}
                onClick={() => setSample(sample + 1)}
              >
                ›
              </button>
            </div>
          )}
        </div>
      )}

      <NameSuggestions
        names={suggestions}
        rows={recording.speakers.rows}
        speakerId={speakerId}
        onPick={setName}
        onMerge={() => openMerge(speakerId)}
      />

      <label className="grid gap-1 text-sm text-ink">
        <span className="sr-only">Name</span>
        <input
          ref={input}
          value={name}
          placeholder="Or type a name"
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => event.key === 'Enter' && void save()}
          className="rounded-lg border border-edge px-3 py-2"
        />
      </label>
      {tooLong && (
        <p role="alert" className="text-meta text-danger">
          Names can be up to {maxLength} characters.
        </p>
      )}
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}

      <div className="flex items-center justify-between gap-2">
        <p className="text-meta text-ink-muted">
          Names {row.lines} {row.lines === 1 ? 'line' : 'lines'} · {row.talkLabel}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            className="rounded-lg border border-edge px-3 py-1.5 text-sm text-ink"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!valid || saving}
            className="rounded-lg bg-signal px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
            onClick={() => void save()}
          >
            {valid ? `Name ${trimmed}` : 'Name'}
          </button>
        </div>
      </div>
    </div>
  );
}
