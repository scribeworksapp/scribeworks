import { useEffect, useMemo, useRef } from 'react';
import type { TranscriptSegment } from '../../api/recordingsTypes';
import type { Match } from './findMatches';
import { groupTurns } from './speakers/groupTurns';
import { LineCheckbox } from './speakers/LineCheckbox';
import { useSpeakerActions } from './speakers/SpeakerActions';
import { TurnHeader } from './speakers/TurnHeader';
import { useSplitMenu } from './speakers/useSplitMenu';

type Props = {
  segments: TranscriptSegment[];
  playing: number;
  matches: Match[];
  activeMatch: number;
  // The line an agent's link opened the page at: scrolled into view once.
  linkedLine?: number;
  onSeek: (startMs: number) => void;
};

function Line({
  text,
  matches,
  activeMatch,
}: {
  text: string;
  matches: [Match, number][];
  activeMatch: number;
}) {
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const [match, index] of matches) {
    parts.push(text.slice(at, match.start));
    parts.push(
      <mark
        key={index}
        data-active={index === activeMatch}
        className={`rounded-sm px-0.5 text-ink ${index === activeMatch ? 'bg-signal' : 'bg-wait-soft'}`}
      >
        {text.slice(match.start, match.end)}
      </mark>,
    );
    at = match.end;
  }
  parts.push(text.slice(at));
  return <>{parts}</>;
}

export function TranscriptView({
  segments,
  playing,
  matches,
  activeMatch,
  linkedLine,
  onSeek,
}: Props) {
  const { recording } = useSpeakerActions();
  const { lineProps, menu } = useSplitMenu();
  const turns = useMemo(
    () => groupTurns(segments, recording.speakers.rows),
    [segments, recording.speakers.rows],
  );
  const activeSegment = matches[activeMatch]?.segment;
  const lineRefs = useRef<(HTMLLIElement | null)[]>([]);
  useEffect(() => {
    if (activeSegment !== undefined)
      lineRefs.current[activeSegment]?.scrollIntoView?.({ block: 'center' });
  }, [activeSegment, activeMatch]);

  // The linked line is scrolled into view, then kept there while the layout settles (fonts, late content above),
  // until the person scrolls, types, clicks or plays.
  useEffect(() => {
    if (linkedLine === undefined || linkedLine < 0) return;
    const scrollToLine = () => lineRefs.current[linkedLine]?.scrollIntoView?.({ block: 'center' });
    scrollToLine();
    const events = ['wheel', 'touchmove', 'keydown', 'pointerdown'] as const;
    const observer =
      typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(scrollToLine);
    let stopped = false;
    const stop = () => {
      stopped = true;
      observer?.disconnect();
      for (const e of events) window.removeEventListener(e, stop);
      document.removeEventListener('play', stop, true);
    };
    observer?.observe(document.body);
    observer?.observe(document.documentElement);
    for (const e of events) window.addEventListener(e, stop, { passive: true });
    // Media events don't bubble: listen in the capture phase for the player starting.
    document.addEventListener('play', stop, true);
    void document.fonts?.ready.then(() => {
      if (!stopped) scrollToLine();
    });
    return stop;
  }, [linkedLine]);

  return (
    <div className="grid gap-0.5 p-2">
      {turns.map((turn) => (
        <section key={turn.lines[0].segment.index} className="grid gap-0.5">
          <TurnHeader speaker={turn.speaker} />
          <ol className="grid gap-0.5">
            {turn.lines.map(({ segment, position: i }) => (
              <li
                key={segment.index}
                ref={(el) => {
                  lineRefs.current[i] = el;
                }}
                aria-current={i === playing ? 'true' : undefined}
                className={`flex items-stretch rounded-lg ${i === playing ? 'bg-signal-soft' : ''}`}
              >
                <LineCheckbox index={segment.index} />
                <button
                  type="button"
                  onClick={() => onSeek(segment.startMs)}
                  className="grid min-w-0 flex-1 grid-cols-[5rem_1fr] gap-5 px-3 py-0 text-left"
                >
                  <span
                    className={`font-mono text-meta leading-8 ${i === playing ? 'font-bold text-signal-text' : 'text-ink-muted'}`}
                  >
                    {segment.timeLabel}
                  </span>
                  <span
                    tabIndex={0}
                    {...lineProps(segment)}
                    className="text-[1.0625rem] leading-8 text-ink"
                  >
                    <Line
                      text={segment.text}
                      matches={matches
                        .map((m, idx): [Match, number] => [m, idx])
                        .filter(([m]) => m.segment === i)}
                      activeMatch={activeMatch}
                    />
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      ))}
      {menu}
    </div>
  );
}
