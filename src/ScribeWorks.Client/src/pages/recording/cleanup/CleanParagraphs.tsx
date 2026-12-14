import { Fragment, useEffect, useMemo, useRef } from 'react';
import type { CleanupFix, CleanupSegment } from '../../../api/cleanupTypes';
import type { SpeakerRow, TranscriptSegment } from '../../../api/recordingsTypes';
import type { Match } from '../findMatches';
import { CorrectButton } from '../correct/CorrectButton';
import { LineEditor } from '../correct/LineEditor';
import { groupTurns } from '../speakers/groupTurns';
import { TurnHeader } from '../speakers/TurnHeader';
import { selectionIsCollapsed } from './useTextSelection';
import { LanguageTag, sharedTag } from '../languages/LanguageTag';
import { VocabFixMark } from './VocabFixMark';

type Props = {
  segments: CleanupSegment[];
  recordingSegments?: TranscriptSegment[];
  speakers?: SpeakerRow[];
  // A position in recordingSegments (or a segment index when recordingSegments is left out).
  playing: number;
  matches: Match[];
  activeMatch: number;
  onSeek: (startMs: number) => void;
};

type Paragraph = {
  key: number;
  timeLabel: string;
  startMs: number;
  items: [CleanupSegment, number][];
};

// A paragraph starts at a segment flagged paragraphStart, and the first segment of a turn always starts one.
function paragraphsOf(lines: { segment: CleanupSegment; position: number }[]): Paragraph[] {
  const result: Paragraph[] = [];
  lines.forEach(({ segment, position }) => {
    const last = result[result.length - 1];
    if (last === undefined || segment.paragraphStart) {
      result.push({
        key: segment.index,
        timeLabel: segment.timeLabel,
        startMs: segment.startMs,
        items: [[segment, position]],
      });
    } else last.items.push([segment, position]);
  });
  return result;
}

// The find matches that fall inside [from, to) of the segment text, clipped to it.
function Marked({
  text,
  from,
  to,
  matches,
  activeMatch,
}: {
  text: string;
  from: number;
  to: number;
  matches: [Match, number][];
  activeMatch: number;
}) {
  const parts: React.ReactNode[] = [];
  let at = from;
  for (const [match, index] of matches) {
    const start = Math.max(match.start, from);
    const end = Math.min(match.end, to);
    if (start >= end) continue;
    parts.push(text.slice(at, start));
    parts.push(
      <mark
        key={index}
        data-active={index === activeMatch}
        className={`rounded-sm px-0.5 text-ink ${index === activeMatch ? 'bg-signal' : 'bg-wait-soft'}`}
      >
        {text.slice(start, end)}
      </mark>,
    );
    at = end;
  }
  parts.push(text.slice(at, to));
  return <>{parts}</>;
}

function Sentence({
  segment,
  playing,
  matches,
  activeMatch,
  onSeek,
  refCallback,
}: {
  segment: CleanupSegment;
  playing: boolean;
  matches: [Match, number][];
  activeMatch: number;
  onSeek: (startMs: number) => void;
  refCallback: (el: HTMLSpanElement | null) => void;
}) {
  // A drag that selects text ends in a click; only a plain click seeks.
  const seek = () => {
    if (selectionIsCollapsed()) onSeek(segment.startMs);
  };
  const fixes: CleanupFix[] = segment.keptRaw
    ? []
    : [...segment.fixes].sort((a, b) => a.start - b.start);
  const pieces: React.ReactNode[] = [];
  let at = 0;
  for (const fix of fixes) {
    if (fix.start < at || fix.end > segment.text.length) continue;
    pieces.push(
      <Marked
        key={`t${at}`}
        text={segment.text}
        from={at}
        to={fix.start}
        matches={matches}
        activeMatch={activeMatch}
      />,
      <VocabFixMark key={`f${fix.start}`} fix={fix} onSeek={seek}>
        <Marked
          text={segment.text}
          from={fix.start}
          to={fix.end}
          matches={matches}
          activeMatch={activeMatch}
        />
      </VocabFixMark>,
    );
    at = fix.end;
  }
  pieces.push(
    <Marked
      key={`t${at}`}
      text={segment.text}
      from={at}
      to={segment.text.length}
      matches={matches}
      activeMatch={activeMatch}
    />,
  );
  // A sentence with fixes is reached from the keyboard through its marks; one without is a button itself.
  const plain = fixes.length === 0;
  return (
    <span
      ref={refCallback}
      data-testid="cleanup-sentence"
      data-kept-raw={segment.keptRaw}
      data-line-index={segment.index}
      data-line-view="clean"
      aria-current={playing ? 'true' : undefined}
      role={plain ? 'button' : undefined}
      tabIndex={plain ? 0 : undefined}
      onClick={seek}
      onKeyDown={
        plain
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                seek();
              }
            }
          : undefined
      }
      className={`cursor-pointer rounded-sm ${playing ? 'bg-signal-soft' : ''} ${
        segment.keptRaw ? 'italic text-ink-muted' : ''
      }`}
    >
      {pieces}
      {segment.keptRaw && (
        <span
          data-not-line-text
          className="ml-1 rounded-sm border border-edge px-1 text-[0.6875rem] not-italic text-ink-muted"
        >
          kept raw
        </span>
      )}{' '}
    </span>
  );
}

export function CleanParagraphs({
  segments,
  recordingSegments,
  speakers = [],
  playing,
  matches,
  activeMatch,
  onSeek,
}: Props) {
  // Each clean line has the speaker of the recording line with the same index.
  const turns = useMemo(() => {
    const speakerOf = new Map((recordingSegments ?? []).map((s) => [s.index, s.speakerId]));
    const withSpeaker = segments.map((segment) => ({
      ...segment,
      speakerId: speakerOf.get(segment.index) ?? null,
    }));
    return groupTurns(withSpeaker, speakers).map((turn) => ({
      speaker: turn.speaker,
      paragraphs: paragraphsOf(turn.lines),
    }));
  }, [segments, recordingSegments, speakers]);
  const playingIndex = recordingSegments ? recordingSegments[playing]?.index : playing;
  const activeSegment = matches[activeMatch]?.segment;
  const sentenceRefs = useRef<(HTMLSpanElement | null)[]>([]);
  useEffect(() => {
    if (activeSegment !== undefined)
      sentenceRefs.current[activeSegment]?.scrollIntoView?.({ block: 'center' });
  }, [activeSegment, activeMatch]);
  const tagOf = useMemo(
    () => new Map((recordingSegments ?? []).map((s) => [s.index, s.languageTag])),
    [recordingSegments],
  );
  const indexed = useMemo(() => matches.map((m, idx): [Match, number] => [m, idx]), [matches]);

  return (
    <div className="grid gap-3 p-4">
      {turns.map((turn) => (
        <Fragment key={turn.paragraphs[0].key}>
          {turn.speaker !== null && <TurnHeader speaker={turn.speaker} checkboxes={false} />}
          {turn.paragraphs.map((paragraph) => (
            <div
              key={paragraph.key}
              data-testid="cleanup-paragraph"
              className="grid grid-cols-[5rem_1fr] gap-5 px-3"
            >
              <button
                type="button"
                onClick={() => onSeek(paragraph.startMs)}
                className="self-start text-left font-mono text-meta leading-8 text-ink-muted"
              >
                {paragraph.timeLabel}
              </button>
              <p className="text-[1.0625rem] leading-8 text-ink">
                {paragraph.items.map(([segment, position]) => (
                  <LineEditor
                    key={segment.index}
                    index={segment.index}
                    view="clean"
                    text={segment.text}
                  >
                    <CorrectButton index={segment.index} view="clean">
                      <Sentence
                        segment={segment}
                        playing={segment.index === playingIndex}
                        matches={indexed.filter(([m]) => m.segment === position)}
                        activeMatch={activeMatch}
                        onSeek={onSeek}
                        refCallback={(el) => {
                          sentenceRefs.current[position] = el;
                        }}
                      />
                    </CorrectButton>
                  </LineEditor>
                ))}
                {(() => {
                  const tag = sharedTag(paragraph.items.map(([s]) => tagOf.get(s.index) ?? null));
                  return tag && <LanguageTag code={tag} />;
                })()}
              </p>
            </div>
          ))}
        </Fragment>
      ))}
    </div>
  );
}
