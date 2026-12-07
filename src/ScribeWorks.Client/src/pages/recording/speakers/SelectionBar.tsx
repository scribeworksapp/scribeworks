import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { PlayIcon, PlusIcon, SwapIcon } from '../../../components/icons';
import { ApiError } from '../../../api/client';
import { moveSegments } from '../../../api/speakers';
import { formatClock } from '../formatClock';
import { useLineSelection } from './LineSelection';
import { useSpeakerActions } from './SpeakerActions';
import { SpeakerAvatar } from './SpeakerAvatar';
import { testIds } from './testIds';

function moveErrorText(error: unknown): string {
  if (error instanceof ApiError && error.message === 'speakers_busy')
    return 'Speakers are being identified for this recording. Try again when it has finished.';
  return 'Couldn’t move these lines. Try again.';
}

// W9: pinned to the bottom of the window, as drawn, so its menu opens upward and stays on screen. The count and time span of the ticked lines, with Move to (a speaker, or a new one) and Play.
export function SelectionBar() {
  const { recording, apply, playClip } = useSpeakerActions();
  const { enabled, selected, clear } = useLineSelection();
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  // Focus goes into the menu when it opens; a press outside closes it.
  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const onPress = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menu.current?.contains(target) && !trigger.current?.contains(target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPress);
    return () => document.removeEventListener('pointerdown', onPress);
  }, [open]);

  const menuKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
      return;
    }
    if (event.key === 'Tab') {
      setOpen(false);
      return;
    }
    if ((event.target as HTMLElement).getAttribute('role') !== 'menuitem') return;
    const items = Array.from(
      menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    );
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
    if (items.length === 0 || !keys.includes(event.key)) return;
    event.preventDefault();
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? items.length - 1
          : (at + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  };

  const lines = recording.segments.filter((s) => selected.includes(s.index));
  if (!enabled || lines.length === 0)
    return <div data-testid={testIds.selectionBar} className="contents" />;

  const startMs = Math.min(...lines.map((l) => l.startMs));
  const endMs = Math.max(...lines.map((l) => l.endMs));
  const count = `${lines.length} ${lines.length === 1 ? 'line' : 'lines'}`;

  async function move(toSpeakerId: string | null) {
    setSending(true);
    setError(null);
    try {
      apply(await moveSegments(recording.id, selected, toSpeakerId));
      setOpen(false);
      clear();
    } catch (e) {
      setError(moveErrorText(e));
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      data-testid={testIds.selectionBar}
      role="region"
      aria-label="Selected lines"
      className="fixed bottom-20 left-1/2 z-30 grid w-fit max-w-[calc(100vw-2rem)] -translate-x-1/2 gap-2 rounded-xl bg-ink p-2 text-panel shadow-lg"
    >
      <div className="flex items-center gap-3">
        <span className="px-1 font-bold">{count}</span>
        <span className="font-mono text-meta">
          {formatClock(startMs / 1000)}–{formatClock(endMs / 1000)}
        </span>
        <div className="relative">
          <button
            ref={trigger}
            type="button"
            aria-haspopup="menu"
            aria-expanded={open}
            disabled={sending}
            onClick={() => setOpen((o) => !o)}
            className="flex items-center gap-1.5 rounded-lg bg-panel px-3 py-1.5 text-sm font-bold text-ink"
          >
            <SwapIcon data-testid="move-to-icon" />
            Move to ▾
          </button>
          {open && (
            <div
              role="menu"
              aria-label={`Move ${count} to`}
              ref={menu}
              onKeyDown={menuKeys}
              className="absolute bottom-full left-0 z-20 mb-1 grid w-max min-w-56 gap-0.5 rounded-xl border border-edge bg-panel p-1 text-ink shadow-lg"
            >
              <p className="px-2 pt-1 pb-0.5 text-xs font-bold tracking-widest text-ink-muted uppercase">
                Move {count} to
              </p>
              {recording.speakers.rows.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  role="menuitem"
                  disabled={sending}
                  onClick={() => void move(row.id)}
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-signal-soft focus:bg-signal-soft"
                >
                  <SpeakerAvatar row={row} size="sm" />
                  <span className="whitespace-nowrap">{row.label}</span>
                  {row.name !== null && !row.isYou && (
                    <span className="ml-auto pl-2 font-mono text-meta font-normal whitespace-nowrap text-ink-muted">
                      was Speaker {row.number}
                    </span>
                  )}
                </button>
              ))}
              <button
                type="button"
                role="menuitem"
                disabled={sending}
                onClick={() => void move(null)}
                className="flex items-center gap-2 rounded-lg border-t border-edge px-2 py-1.5 text-left text-sm hover:bg-signal-soft focus:bg-signal-soft"
              >
                <PlusIcon data-testid="new-speaker-icon" />
                New speaker
              </button>
            </div>
          )}
        </div>
        <button
          type="button"
          disabled={recording.audioUrl === null}
          onClick={() => playClip(startMs, endMs)}
          className="flex items-center gap-1.5 rounded-lg border border-panel px-3 py-1.5 text-sm font-bold disabled:opacity-50"
        >
          <PlayIcon data-testid="selection-play-icon" />
          Play
        </button>
        <button
          type="button"
          aria-label="Clear selection"
          onClick={clear}
          className="px-1.5 text-lg leading-none"
        >
          ×
        </button>
      </div>
      {error !== null && (
        <p role="alert" className="px-1 text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
