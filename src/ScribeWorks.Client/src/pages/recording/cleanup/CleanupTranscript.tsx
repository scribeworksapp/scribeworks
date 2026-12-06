import type { CleanupView, CleanupViewName } from '../../../api/cleanupTypes';
import type { Match } from '../findMatches';
import { cleanupTestIds } from './testIds';

export type CleanupTranscriptProps = {
  cleanup: CleanupView;
  view: CleanupViewName;
  playing: number;
  matches: Match[];
  activeMatch: number;
  onSeek: (startMs: number) => void;
};

// TODO: the clean transcript: paragraphs, vocabulary fixes marked, kept-raw lines, find highlights and click to play.
export function CleanupTranscript(props: CleanupTranscriptProps) {
  void props;
  return <div data-testid={cleanupTestIds.transcript} hidden />;
}
