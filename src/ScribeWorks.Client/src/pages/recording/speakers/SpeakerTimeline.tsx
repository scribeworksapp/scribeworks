import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSpeakerActions } from './SpeakerActions';
import { SpeakerAvatar } from './SpeakerAvatar';
import { testIds } from './testIds';
import { layoutTimeline, playheadPx } from './timelineLayout';

// Written out in full so Tailwind finds each class. Index 0 is grey: the seventh speaker on.
const blockTints = [
  'bg-speaker-0-ink',
  'bg-speaker-1-ink',
  'bg-speaker-2-ink',
  'bg-speaker-3-ink',
  'bg-speaker-4-ink',
  'bg-speaker-5-ink',
  'bg-speaker-6-ink',
];

// Who spoke when: a lane per speaker under the player, a block for each turn, and the playhead. Clicking a block plays from its start.
export function SpeakerTimeline() {
  const { recording, currentMs, seek } = useSpeakerActions();
  const { speakers, durationMs } = recording;
  const track = useRef<HTMLDivElement>(null);
  const [trackPx, setTrackPx] = useState(0);
  const shown = speakers.state === 'done' && speakers.rows.length > 0;

  useLayoutEffect(() => {
    const element = track.current;
    if (!element) return;
    const measure = () => setTrackPx(element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [shown]);

  const lanes = useMemo(
    () => layoutTimeline(speakers.rows, speakers.timeline, durationMs, trackPx),
    [speakers.rows, speakers.timeline, durationMs, trackPx],
  );

  if (!shown) return null;

  return (
    <div
      data-testid={testIds.speakerTimeline}
      className="mt-3 max-h-48 overflow-y-auto rounded-lg border border-edge p-2"
    >
      <div className="relative">
        <ul className="m-0 grid list-none gap-1 p-0">
          {lanes.map(({ row, blocks }) => (
            <li
              key={row.id}
              role="group"
              aria-label={`${row.label}, talks for ${row.talkLabel}`}
              data-speaker-id={row.id}
              className="grid grid-cols-[7rem_1fr] items-center gap-2"
            >
              <span className="flex min-w-0 items-center gap-1.5 text-xs">
                <SpeakerAvatar row={row} size="sm" />
                <span className="truncate">{row.label}</span>
              </span>
              <div className="relative h-4">
                <span aria-hidden="true" className="absolute inset-x-0 top-1/2 h-px bg-edge" />
                {blocks.map((block) => (
                  <button
                    key={`${block.startMs}-${block.endMs}`}
                    type="button"
                    aria-label={`Play ${row.label} from here`}
                    data-start-ms={block.startMs}
                    onClick={() => seek(block.startMs)}
                    style={{ left: block.leftPx, width: block.widthPx }}
                    className={`absolute top-0 h-4 cursor-pointer rounded-sm border-0 p-0 opacity-70 hover:opacity-100 ${blockTints[row.tint] ?? blockTints[0]}`}
                  />
                ))}
              </div>
            </li>
          ))}
        </ul>
        {/* Covers the lanes' track column (7rem label + 0.5rem gap); it is measured and carries the playhead. */}
        <div
          ref={track}
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 left-[7.5rem]"
        >
          <div
            data-testid="timeline-playhead"
            style={{ left: playheadPx(currentMs, durationMs, trackPx) }}
            className="absolute inset-y-0 w-0.5 bg-ink"
          />
        </div>
      </div>
    </div>
  );
}
