import type { SpeakerRow, TranscriptSegment } from '../../../api/recordingsTypes';
import type { CleanupView, CleanupViewName } from '../../../api/cleanupTypes';
import type { Match } from '../findMatches';
import { CleanParagraphs } from './CleanParagraphs';
import { cleanupTestIds } from './testIds';

export type CleanupTranscriptProps = {
  cleanup: CleanupView;
  view: CleanupViewName;
  // The recording's lines and speakers: a clean line takes the speaker and the language tag of the line with its
  // index.
  recordingSegments?: TranscriptSegment[];
  speakers?: SpeakerRow[];
  // A position in recordingSegments.
  playing: number;
  matches: Match[];
  activeMatch: number;
  onSeek: (startMs: number) => void;
};

// The clean transcript: paragraphs of sentences under the speaker's name when there are speakers, vocabulary fixes marked, kept-raw sentences shown as heard.
export function CleanupTranscript({
  cleanup,
  recordingSegments,
  speakers,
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
        speakers={speakers}
        playing={playing}
        matches={matches}
        activeMatch={activeMatch}
        onSeek={onSeek}
      />
    </div>
  );
}
