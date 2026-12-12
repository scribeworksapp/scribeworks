import type { TranscriptSegment } from '../../../api/recordingsTypes';
import type { CleanupView, CleanupViewName } from '../../../api/cleanupTypes';
import type { Match } from '../findMatches';
import { CleanParagraphs } from './CleanParagraphs';
import { cleanupTestIds } from './testIds';

export type CleanupTranscriptProps = {
  cleanup: CleanupView;
  view: CleanupViewName;
  // The recording's lines: a clean line takes its language tag from the line with its index.
  recordingSegments?: TranscriptSegment[];
  playing: number;
  matches: Match[];
  activeMatch: number;
  onSeek: (startMs: number) => void;
};

// The clean transcript: paragraphs of sentences, vocabulary fixes marked, kept-raw sentences shown as heard.
export function CleanupTranscript({
  cleanup,
  recordingSegments,
  playing,
  matches,
  activeMatch,
  onSeek,
}: CleanupTranscriptProps) {
  return (
    <div data-testid={cleanupTestIds.transcript}>
      <CleanParagraphs
        segments={cleanup.segments ?? []}
        recordingSegments={recordingSegments}
        playing={playing}
        matches={matches}
        activeMatch={activeMatch}
        onSeek={onSeek}
      />
    </div>
  );
}
