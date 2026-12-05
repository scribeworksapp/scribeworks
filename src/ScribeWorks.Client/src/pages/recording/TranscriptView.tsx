import { useEffect, useRef } from 'react';
import type { TranscriptSegment } from '../../api/recordingsTypes';
import { formatClock } from './formatClock';
import type { Match } from './findMatches';

type Props = {
  segments: TranscriptSegment[];
  playing: number;
  matches: Match[];
  activeMatch: number;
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

export function TranscriptView({ segments, playing, matches, activeMatch, onSeek }: Props) {
  const activeSegment = matches[activeMatch]?.segment;
  const lineRefs = useRef<(HTMLLIElement | null)[]>([]);
  useEffect(() => {
    if (activeSegment !== undefined)
      lineRefs.current[activeSegment]?.scrollIntoView?.({ block: 'center' });
  }, [activeSegment, activeMatch]);

  return (
    <ol className="grid gap-0.5 p-2">
      {segments.map((segment, i) => (
        <li
          key={segment.startMs}
          ref={(el) => {
            lineRefs.current[i] = el;
          }}
          aria-current={i === playing ? 'true' : undefined}
          className={`rounded-lg ${i === playing ? 'bg-signal-soft' : ''}`}
        >
          <button
            type="button"
            onClick={() => onSeek(segment.startMs)}
            className="grid w-full grid-cols-[5rem_1fr] gap-5 px-3 py-0 text-left"
          >
            <span
              className={`font-mono text-meta leading-8 ${i === playing ? 'font-bold text-signal-text' : 'text-ink-muted'}`}
            >
              {formatClock(segment.startMs / 1000)}
            </span>
            <span className="text-[1.0625rem] leading-8 text-ink">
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
  );
}
