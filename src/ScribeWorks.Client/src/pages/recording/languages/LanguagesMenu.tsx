import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { RecordingLanguages } from '../../../api/recordingsTypes';

// A time label takes about this much of the bar per character (the pop-up is roughly 290 px wide, a mono character 7 px).
const PERCENT_PER_CHAR = 2.6;
const widthOf = (label: string) => label.length * PERCENT_PER_CHAR + 1;

type Tick = { at: number; label: string; end?: boolean };

// The bar's labels: each stretch's start, then the recording's length. Labels that don't fit are left out; each stretch
// keeps its full text in its title.
function ticksOf(languages: RecordingLanguages, durationMs: number, lengthLabel: string): Tick[] {
  const total = Math.max(durationMs, 1);
  const ticks: Tick[] = [];
  let free = 0;
  const endAt = 100 - widthOf(lengthLabel);
  for (const span of languages.spans) {
    const at = Math.min((span.fromMs / total) * 100, 100);
    const to = at + widthOf(span.timeLabel);
    if (at >= free && to <= endAt) {
      ticks.push({ at, label: span.timeLabel });
      free = to;
    }
  }
  ticks.push({ at: 100, label: lengthLabel, end: true });
  return ticks;
}

function SpansBar({
  languages,
  durationMs,
  lengthLabel,
}: {
  languages: RecordingLanguages;
  durationMs: number;
  lengthLabel: string;
}) {
  const { spans } = languages;
  const total = Math.max(durationMs, 1);
  const ticks = useMemo(
    () => ticksOf(languages, durationMs, lengthLabel),
    [languages, durationMs, lengthLabel],
  );
  if (spans.length < 2)
    return <span className="text-ink">{spans[0]?.label ?? languages.label}</span>;
  return (
    <div className="grid gap-1">
      <ol data-testid="language-spans" className="flex w-full gap-px overflow-hidden rounded-md">
        {spans.map((span, i) => {
          const end = spans[i + 1]?.fromMs ?? durationMs;
          const share = Math.max(end - span.fromMs, 0) / total;
          // A stretch with two or more languages is blue, one language is green.
          const several = span.shortLabel.includes('+');
          return (
            <li
              key={span.fromMs}
              title={`${span.timeLabel} · ${span.label}`}
              style={{ flex: `${Math.max(share, 0.005)} 1 0` }}
              className={`min-w-0 overflow-hidden px-1 py-1 text-xs font-bold whitespace-nowrap ${
                several ? 'bg-info-soft text-info' : 'bg-ok-soft text-ok'
              }`}
            >
              <span className="block truncate">{span.shortLabel}</span>
            </li>
          );
        })}
      </ol>
      <div className="relative h-4 font-mono text-meta text-ink-muted" aria-hidden="true">
        {ticks.map((tick) => (
          <span
            key={`${tick.at}-${tick.label}`}
            style={tick.end ? { right: 0 } : { left: `${tick.at}%` }}
            className="absolute top-0"
          >
            {tick.label}
          </span>
        ))}
      </div>
    </div>
  );
}

// The languages in the line under the title: a dotted label that opens the spans bar and the word shares. It opens on
// hover, on keyboard focus and on click or tap; Escape, a click outside or moving away closes it.
export function LanguagesMenu({
  languages,
  durationMs,
  lengthLabel,
}: {
  languages: RecordingLanguages;
  durationMs: number;
  lengthLabel: string;
}) {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = hover || focus || pinned;
  const root = useRef<HTMLSpanElement>(null);
  const pop = useRef<HTMLSpanElement>(null);
  const [shift, setShift] = useState(0);
  const popId = useId();
  const close = () => {
    setHover(false);
    setFocus(false);
    setPinned(false);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) close();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  // Keep the pop-up inside the window: it opens under the label and is moved sideways when that would cross an edge.
  useLayoutEffect(() => {
    if (!open || !pop.current) return;
    const rect = pop.current.getBoundingClientRect();
    const margin = 8;
    const natural = rect.left - shift;
    const right = natural + rect.width;
    const width = document.documentElement.clientWidth;
    let next = 0;
    if (right > width - margin) next = width - margin - right;
    if (natural + next < margin) next = margin - natural;
    if (next !== shift) setShift(next);
  }, [open, shift]);

  return (
    <span
      ref={root}
      className="relative inline-block"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocus(true)}
      onBlur={(e) => {
        if (!root.current?.contains(e.relatedTarget as Node)) setFocus(false);
      }}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? popId : undefined}
        onClick={() => setPinned((p) => !p)}
        className="cursor-pointer border-b border-dotted border-ink-muted text-ink"
      >
        {languages.label}
      </button>
      {open && (
        <span
          ref={pop}
          id={popId}
          role="group"
          aria-label="Languages"
          style={{ left: shift }}
          className="absolute top-full z-10 block w-[min(20.625rem,calc(100vw-1rem))] pt-1"
        >
          <span className="panel grid gap-2 px-3.5 py-3 text-sm text-ink-dim shadow-lg">
            <b className="text-ink">Languages</b>
            <SpansBar languages={languages} durationMs={durationMs} lengthLabel={lengthLabel} />
            <span>
              {languages.heardLabel && <span>{languages.heardLabel}. </span>}
              <span>The summary is in {languages.mainLabel}.</span>
            </span>
          </span>
        </span>
      )}
    </span>
  );
}
