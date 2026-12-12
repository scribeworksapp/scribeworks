import type { RecordingPage } from '../../../api/recordingsTypes';
import { loadCleanup } from './testLoad';

// The recording with a finished clean-up whose sentences are the recording's own lines (same index, same words).
// A new paragraph starts every third line, whoever speaks, so a paragraph can span two speakers.
export function withCleanText(view: RecordingPage): RecordingPage {
  const ready = loadCleanup('cleanup-ready');
  return {
    ...view,
    cleanup: {
      ...ready,
      segments: view.segments.map((s, position) => ({
        index: s.index,
        startMs: s.startMs,
        timeLabel: s.timeLabel,
        text: s.text,
        paragraphStart: position % 3 === 0,
        keptRaw: false,
        fixes: [],
      })),
    },
  };
}
