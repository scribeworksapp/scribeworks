import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { PlayIcon, ScissorsIcon, SwapIcon } from '../../../components/icons';
import { ApiError } from '../../../api/client';
import type { TranscriptSegment } from '../../../api/recordingsTypes';
import { moveSegments, splitSegment } from '../../../api/speakers';
import { useSpeakerActions } from './SpeakerActions';
import { SpeakerAvatar } from './SpeakerAvatar';
import { testIds } from './testIds';
import { useModal } from './useModal';
import type { OpenVia } from './useLineGestures';
import { rangeOver, wordLabel, wordStarts } from './wordAt';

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
  // The line's text element, to mark where the second part starts.
  lineElement?: HTMLElement | null;
  onClose: () => void;
};

// W10: split the line before a word, move the whole line, or play from it.
export function SplitLineMenu({ segment, via, at, splitAt, lineElement = null, onClose }: Props) {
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
  const valueId = useId();
  const [picking, setPicking] = useState(false);
  const listbox = useRef<HTMLDivElement>(null);
  const needsPicker = via === 'key' && splitAt === null;

  useModal(menu, onClose, '[role="menuitem"], select');

  // A press outside closes the menu (Escape is the modal's).
  useEffect(() => {
    const onPress = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) onClose();
    };
    document.addEventListener('pointerdown', onPress);
    return () => document.removeEventListener('pointerdown', onPress);
  }, [onClose]);

  const arrows = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    // In the word list an arrow key still changes the option.
    if ((event.target as HTMLElement).getAttribute('role') !== 'menuitem') return;
    const items = Array.from(
      menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    );
    if (items.length === 0) return;
    event.preventDefault();
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === 'ArrowDown' ? at + 1 : at - 1;
    items[(next + items.length) % items.length]?.focus();
  };

  // A dotted underline under the second part, from the word at the caret to the end of the line.
  useEffect(() => {
    if (start === null || lineElement === null || typeof Highlight === 'undefined') return;
    const range = rangeOver(lineElement, start, lineElement.textContent.length);
    if (range === null) return;
    CSS.highlights.set('split-part', new Highlight(range));
    return () => {
      CSS.highlights.delete('split-part');
    };
  }, [start, lineElement]);

  // The second-part picker: a listbox of the speakers, opened from its row. Arrows move, Enter or Space picks.
  useEffect(() => {
    if (!picking) return;
    const options = listbox.current?.querySelectorAll<HTMLElement>('[role="option"]');
    const selected = Array.from(options ?? []).find(
      (o) => o.getAttribute('aria-selected') === 'true',
    );
    (selected ?? options?.[0])?.focus();
  }, [picking]);

  const choose = (id: string) => {
    setSecondPart(id);
    setPicking(false);
    menu.current?.querySelector<HTMLElement>('[data-testid="second-part-picker"]')?.focus();
  };

  const listKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    const options = Array.from(
      listbox.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [],
    );
    const at = options.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'Escape' || event.key === 'Tab') {
      // Escape closes only the list; Tab leaves the focus on the picker row, inside the dialog's trap.
      event.preventDefault();
      event.stopPropagation();
      setPicking(false);
      menu.current?.querySelector<HTMLElement>('[data-testid="second-part-picker"]')?.focus();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      const next = at + (event.key === 'ArrowDown' ? 1 : -1);
      options[(next + options.length) % options.length]?.focus();
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      const id = rows[at]?.id ?? newSpeaker;
      choose(at === -1 ? secondPart : id);
    }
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

  const chosen = rows.find((row) => row.id === secondPart) ?? null;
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
      aria-modal="true"
      aria-label={`Line actions for ${segment.timeLabel}`}
      data-testid={testIds.splitMenu}
      data-index={segment.index}
      data-via={via}
      style={{ left, top, maxHeight: `calc(100vh - ${top}px - 8px)` }}
      className="panel fixed z-50 grid w-72 gap-1 overflow-y-auto p-2 shadow-lg"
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
            <ScissorsIcon data-testid="split-icon" />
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
          <SwapIcon data-testid="move-line-icon" />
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
          <PlayIcon data-testid="play-from-icon" />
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
          <button
            type="button"
            aria-haspopup="listbox"
            aria-expanded={picking}
            aria-labelledby={`${labelId} ${valueId}`}
            data-testid="second-part-picker"
            className="field flex items-center gap-2 text-left text-sm text-ink"
            onClick={() => setPicking((open) => !open)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                setPicking(true);
              }
            }}
          >
            <span id={valueId} className="flex min-w-0 flex-1 items-center gap-2">
              {chosen && <SpeakerAvatar row={chosen} size="sm" />}
              {chosen ? chosen.label : 'New speaker'}
            </span>
            <span aria-hidden="true" className="text-meta text-ink-muted">
              ▾
            </span>
          </button>
          {picking && (
            <div
              ref={listbox}
              role="listbox"
              data-escape-closes-inner=""
              aria-labelledby={labelId}
              onKeyDown={listKeys}
              className="grid max-h-48 gap-0.5 overflow-y-auto rounded-lg border border-edge p-1"
            >
              {[...rows.map((row) => ({ id: row.id, row })), { id: newSpeaker, row: null }].map(
                ({ id, row }) => (
                  <div
                    key={id}
                    role="option"
                    tabIndex={-1}
                    aria-selected={id === secondPart}
                    onClick={() => choose(id)}
                    className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-ink hover:bg-signal-soft focus:bg-signal-soft"
                  >
                    {row && <SpeakerAvatar row={row} size="sm" />}
                    {row ? row.label : 'New speaker'}
                  </div>
                ),
              )}
            </div>
          )}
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
