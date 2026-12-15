import type { Segment } from '../core/recordings/types';

export interface LineJoiner {
  push(segment: Segment): void;
  // Emits any line still held. The next push starts a new line, so nothing joins across a flush.
  flush(): void;
}

const MAX_GAP_MS = 1000;
const MAX_LINE_MS = 30000;
const CLOSERS = /[\s"'”’»)\]}）］｝」』】]+$/u;
const SENTENCE_END = /[.?!…。？！]$/u;

function endsSentence(text: string): boolean {
  return SENTENCE_END.test(text.replace(CLOSERS, ''));
}

function sameSpeaker(a: Segment, b: Segment): boolean {
  return (a.speaker ?? null) === (b.speaker ?? null);
}

function sameLanguage(a: Segment, b: Segment): boolean {
  return !a.language || !b.language || a.language === b.language;
}

function belongsTogether(held: Segment, next: Segment): boolean {
  return (
    sameSpeaker(held, next) &&
    sameLanguage(held, next) &&
    !endsSentence(held.text) &&
    next.startMs - held.endMs < MAX_GAP_MS &&
    next.endMs - held.startMs <= MAX_LINE_MS
  );
}

// Takes lines in time order and emits them, joined where one speaker's sentence was cut in pieces: the same speaker
// and language, a first piece that has not ended a sentence, a gap under a second, and at most 30 s in all.
export function createLineJoiner(onSegment: (segment: Segment) => void): LineJoiner {
  let held: Segment | null = null;

  const emitHeld = () => {
    if (!held) return;
    const line = held;
    held = null;
    onSegment(line);
  };

  return {
    push: (segment) => {
      if (held && belongsTogether(held, segment)) {
        held = {
          ...held,
          endMs: segment.endMs,
          text: `${held.text} ${segment.text}`,
          // An unknown language takes the one the next piece heard.
          ...(held.language || !segment.language ? {} : { language: segment.language }),
        };
        return;
      }
      emitHeld();
      held = segment;
    },
    flush: emitHeld,
  };
}
