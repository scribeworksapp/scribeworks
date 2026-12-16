import type { Segment } from '../core/recordings/types';
import { isNoiseLine } from '../speech/noiseLines';
import { createLineJoiner } from './lineJoiner';

export interface DecodedLine {
  segment: Segment;
  // How loud the piece was before any gain, or null when it was too short to measure.
  levelDb: number | null;
}

export interface AfterDecode {
  push(line: DecodedLine): void;
  // Delivers whatever the joiner is still holding.
  flush(): void;
}

// The one step every decoded line goes through before it is stored: noise lines are dropped, the rest are joined.
export function createAfterDecode(onSegment: (segment: Segment) => void): AfterDecode {
  const joiner = createLineJoiner(onSegment);
  return {
    push: ({ segment, levelDb }) => {
      if (isNoiseLine(segment.text, levelDb)) return;
      joiner.push(segment);
    },
    flush: () => joiner.flush(),
  };
}
