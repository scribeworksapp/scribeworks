import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { PlayIcon, SearchIcon } from '../../../components/icons';
import { ApiError } from '../../../api/client';
import type { SpeakerName } from '../../../api/recordingsTypes';
import { names as fetchNames, rename } from '../../../api/speakers';
import { useModal } from './useModal';
import { NameSuggestions } from './NameSuggestions';
import { useSpeakerActions } from './SpeakerActions';
import { SpeakerAvatar } from './SpeakerAvatar';
import { testIds } from './testIds';

const maxLength = 100;

function anchorFor(speakerId: string): { top: number; left: number } | null {
  const header = document.querySelector(
    `[data-testid="${testIds.turnHeader}"][data-speaker-id="${speakerId}"]`,
  );
  const from = header ?? document.activeElement;
  if (!(from instanceof HTMLElement) || from === document.body) return null;
  const rect = from.getBoundingClientRect();
  return {
    top: Math.max(8, Math.min(rect.bottom + 8, window.innerHeight - 380)),
    left: Math.max(8, Math.min(rect.left, window.innerWidth - 460)),
  };
}

function failureText(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.message === 'speakers_busy')
      return 'Speakers are being identified for this recording. Try again when it has finished.';
    if (error.message === 'invalid_request')
      return 'That name can’t be used. Use 1 to 100 characters.';
  }
  return 'Couldn’t save the name. Try again.';
}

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

  useModal(dialog, onClose, 'input', { outside: true });

  // The popover never runs off the bottom of the window: if it doesn't fit where it opened, it moves up, and
  // when the window is shorter than the popover it scrolls inside.
  const [top, setTop] = useState<number | null>(null);

  // W7 is a popover under the speaker's turn header (or whatever opened it); with neither on screen it is centred.
  const [anchor] = useState(() => anchorFor(speakerId));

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

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element || !anchor) return;
    const height = element.getBoundingClientRect().height;
    const fits = anchor.top + height <= window.innerHeight - 8;
    setTop(fits ? anchor.top : Math.max(8, window.innerHeight - 8 - height));
  }, [anchor, suggestions.length, sample, error, row]);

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

  return (
    <div
      ref={dialog}
      role="dialog"
      aria-labelledby={titleId}
      data-testid={testIds.nameDialog}
      data-speaker-id={speakerId}
      style={
        anchor
          ? { left: anchor.left, top: top ?? anchor.top, maxHeight: 'calc(100vh - 16px)' }
          : undefined
      }
      className={`panel fixed z-50 grid w-[min(28rem,92vw)] gap-3 overflow-y-auto p-4 shadow-xl ${anchor ? '' : 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2'}`}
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
            <PlayIcon size={14} />
          </button>
          <div className="min-w-0 flex-1">
            <p className="text-sm text-ink">“{shown.text}”</p>
            <p data-testid="sample-label" className="font-mono text-meta text-ink-muted">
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

      <label className="relative grid gap-1 text-sm text-ink">
        <span className="sr-only">Name</span>
        <SearchIcon
          data-testid="name-search-icon"
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-muted"
        />
        <input
          ref={input}
          value={name}
          placeholder="Or type a name"
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => event.key === 'Enter' && void save()}
          className="rounded-lg border border-edge py-2 pr-3 pl-9"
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
