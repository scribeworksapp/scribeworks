import type { Segment } from '../core/recordings/types';

export interface LineJoiner {
  push(segment: Segment): void;
  // Emits any line still held.
  flush(): void;
}

// Takes lines in time order and emits them, joined where one sentence was cut in pieces.
// TODO: hold a line and join it to the next one when they are the same speaker, close in time and the first has not
// ended a sentence; for now every line is emitted as it comes.
export function createLineJoiner(onSegment: (segment: Segment) => void): LineJoiner {
  return {
    push: onSegment,
    flush: () => undefined,
  };
}
