import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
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

// W9: the count and time span of the ticked lines, with Move to (a speaker, or a new one) and Play.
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
      className="sticky top-2 z-10 mx-auto my-2 grid w-fit max-w-full gap-2 rounded-xl bg-ink p-2 text-panel shadow-lg"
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
            className="rounded-lg bg-panel px-3 py-1.5 text-sm font-bold text-ink"
          >
            Move to ▾
          </button>
          {open && (
            <div
              role="menu"
              aria-label={`Move ${count} to`}
              ref={menu}
              onKeyDown={menuKeys}
              className="absolute left-0 top-full z-20 mt-1 grid min-w-56 gap-0.5 rounded-xl border border-edge bg-panel p-1 text-ink shadow-lg"
            >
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
                  {row.label}
                </button>
              ))}
              <button
                type="button"
                role="menuitem"
                disabled={sending}
                onClick={() => void move(null)}
                className="rounded-lg border-t border-edge px-2 py-1.5 text-left text-sm hover:bg-signal-soft focus:bg-signal-soft"
              >
                + New speaker
              </button>
            </div>
          )}
        </div>
        <button
          type="button"
          disabled={recording.audioUrl === null}
          onClick={() => playClip(startMs, endMs)}
          className="rounded-lg border border-panel px-3 py-1.5 text-sm font-bold disabled:opacity-50"
        >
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
