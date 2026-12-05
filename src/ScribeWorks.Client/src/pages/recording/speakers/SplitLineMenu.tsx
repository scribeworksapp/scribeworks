import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { ApiError } from '../../../api/client';
import type { TranscriptSegment } from '../../../api/recordingsTypes';
import { moveSegments, splitSegment } from '../../../api/speakers';
import { useSpeakerActions } from './SpeakerActions';
import { SpeakerAvatar } from './SpeakerAvatar';
import { testIds } from './testIds';
import type { OpenVia } from './useLineGestures';
import { wordLabel, wordStarts } from './wordAt';

// The words for each way a split or a move can fail (K3).
export function lineErrorText(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.message === 'speakers_busy')
      return 'Speakers are being identified for this recording. Try again when it has finished.';
    if (error.message === 'invalid_request')
      return 'This line can’t be split or moved there. Close this and try again.';
  }
  return 'Couldn’t change this line. Try again.';
}

const newSpeaker = '';

type Props = {
  segment: TranscriptSegment;
  via: OpenVia;
  at: { x: number; y: number };
  // Where the second part would start: null when the pointer was on the first word, or there was no pointer.
  splitAt: number | null;
  onClose: () => void;
};

// W10: split the line before a word, move the whole line, or play from it.
export function SplitLineMenu({ segment, via, at, splitAt, onClose }: Props) {
  const { recording, apply, seek } = useSpeakerActions();
  const rows = recording.speakers.rows;
  const others = rows.filter((row) => row.id !== segment.speakerId);
  const [start, setStart] = useState(splitAt);
  const [secondPart, setSecondPart] = useState(others[0]?.id ?? newSpeaker);
  const [moving, setMoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const labelId = useId();
  const needsPicker = via === 'key' && splitAt === null;

  useEffect(() => {
    menu.current?.querySelector<HTMLElement>('[role="menuitem"], select')?.focus();
  }, []);

  // Escape and a press outside close the menu, wherever focus is.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const onPress = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) onClose();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPress);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPress);
    };
  }, [onClose]);

  const arrows = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const items = Array.from(
      menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    );
    if (items.length === 0) return;
    event.preventDefault();
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === 'ArrowDown' ? at + 1 : at - 1;
    items[(next + items.length) % items.length]?.focus();
  };

  const send = async (request: () => Promise<Parameters<typeof apply>[0]>) => {
    setSending(true);
    setError(null);
    try {
      apply(await request());
      onClose();
    } catch (failure) {
      setError(lineErrorText(failure));
      setSending(false);
    }
  };

  const toSpeaker = (id: string) => (id === newSpeaker ? null : id);
  const word = start === null ? null : wordLabel(segment.text, start);
  const left = Math.max(8, Math.min(at.x, window.innerWidth - 300));
  const top = Math.max(8, Math.min(at.y, window.innerHeight - 360));
  const item =
    'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-ink hover:bg-signal-soft focus:bg-signal-soft';

  return (
    <div
      ref={menu}
      role="dialog"
      aria-label={`Line actions for ${segment.timeLabel}`}
      data-testid={testIds.splitMenu}
      data-index={segment.index}
      data-via={via}
      style={{ left, top }}
      className="panel fixed z-50 grid w-72 gap-1 p-2 shadow-lg"
      onKeyDown={arrows}
    >
      <div role="menu" aria-label="What to do with this line" className="grid gap-0.5">
        {start !== null && word !== null && (
          <button
            type="button"
            role="menuitem"
            className={item}
            disabled={sending}
            onClick={() =>
              void send(() =>
                splitSegment(recording.id, segment.index, start, toSpeaker(secondPart)),
              )
            }
          >
            Split line before “{word}”
          </button>
        )}
        <button
          type="button"
          role="menuitem"
          aria-haspopup="menu"
          aria-expanded={moving}
          className={item}
          onClick={() => setMoving((open) => !open)}
        >
          Move this line to
          <span aria-hidden="true" className="ml-auto text-meta text-ink-muted">
            {moving ? '▾' : '▸'}
          </span>
        </button>
        {moving && (
          <div role="menu" aria-label="Move this line to" className="grid gap-0.5 pl-4">
            {others.map((row) => (
              <button
                key={row.id}
                type="button"
                role="menuitem"
                className={item}
                disabled={sending}
                onClick={() => void send(() => moveSegments(recording.id, [segment.index], row.id))}
              >
                <SpeakerAvatar row={row} size="sm" />
                {row.label}
              </button>
            ))}
            <button
              type="button"
              role="menuitem"
              className={item}
              disabled={sending}
              onClick={() => void send(() => moveSegments(recording.id, [segment.index], null))}
            >
              New speaker
            </button>
          </div>
        )}
        <button
          type="button"
          role="menuitem"
          className={item}
          onClick={() => {
            seek(segment.startMs);
            onClose();
          }}
        >
          Play from here
        </button>
      </div>
      {needsPicker && (
        <label className="grid gap-1 border-t border-edge px-3 pt-2 text-meta text-ink-muted">
          Split line before
          <select
            className="field text-sm text-ink"
            value={start ?? ''}
            onChange={(event) =>
              setStart(event.target.value === '' ? null : Number(event.target.value))
            }
          >
            <option value="">Pick a word…</option>
            {wordStarts(segment.text).map((from) => (
              <option key={from} value={from}>
                {wordLabel(segment.text, from)}
              </option>
            ))}
          </select>
        </label>
      )}
      {start !== null && (
        <div className="grid gap-1 border-t border-edge px-3 pt-2">
          <span id={labelId} className="text-meta font-bold uppercase text-ink-muted">
            After the split, the second part is
          </span>
          <select
            aria-labelledby={labelId}
            className="field text-sm text-ink"
            value={secondPart}
            onChange={(event) => setSecondPart(event.target.value)}
          >
            {rows.map((row) => (
              <option key={row.id} value={row.id}>
                {row.label}
              </option>
            ))}
            <option value={newSpeaker}>New speaker</option>
          </select>
        </div>
      )}
      {error && (
        <p role="alert" className="px-3 pt-1 text-meta text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
