import { useRef } from 'react';
import type { CleanupView } from '../../../api/cleanupTypes';
import type { RecordingPage } from '../../../api/recordingsTypes';
import { ToastProvider } from '../../../components/Toast';
import { CleanupTranscript } from '../cleanup/CleanupTranscript';
import { SelectionToolbar } from '../cleanup/SelectionToolbar';
import { STORY_RECORDING } from '../cleanup/storyRecording';
import type { Match } from '../findMatches';
import { SpeakerActionsContext } from '../speakers/SpeakerActions';
import { CorrectingProvider } from './CorrectingContext';
import { CorrectWaitNote } from './CorrectWaitNote';

declare global {
  interface Window {
    // 'seek:<ms>' for each line the transcript was asked to play.
    cleanEvents?: string[];
  }
}

const recording = { id: STORY_RECORDING, segments: [] } as unknown as RecordingPage;
const nothing = () => undefined;

// The real clean transcript (CleanupTranscript, so CleanParagraphs and its sentences, fix marks and find marks) with the
// selection toolbar, inside the contexts the recording page gives them, for component tests.
export function CorrectCleanStory({
  cleanup,
  matches = [],
  canCorrect = true,
}: {
  cleanup: CleanupView;
  matches?: Match[];
  canCorrect?: boolean;
}) {
  const transcript = useRef<HTMLDivElement>(null);
  return (
    <ToastProvider>
      <SpeakerActionsContext.Provider
        value={{
          recording,
          currentMs: 0,
          apply: nothing,
          openName: nothing,
          openMerge: nothing,
          merged: nothing,
          seek: nothing,
          playClip: nothing,
        }}
      >
        <CorrectingProvider
          canCorrect={canCorrect}
          waitLabel={null}
          view="clean"
          replacePage={nothing}
        >
          <CorrectWaitNote />
          <div ref={transcript}>
            <CleanupTranscript
              cleanup={cleanup}
              view="clean"
              playing={-1}
              matches={matches}
              activeMatch={0}
              onSeek={(ms) => (window.cleanEvents ??= []).push(`seek:${ms}`)}
            />
          </div>
          <SelectionToolbar
            recordingId={STORY_RECORDING}
            isAdmin={false}
            containerRef={transcript}
          />
        </CorrectingProvider>
      </SpeakerActionsContext.Provider>
    </ToastProvider>
  );
}
