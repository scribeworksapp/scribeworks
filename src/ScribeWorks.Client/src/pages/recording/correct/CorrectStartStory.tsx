import { useRef } from 'react';
import type { CleanupViewName } from '../../../api/cleanupTypes';
import type { RecordingPage } from '../../../api/recordingsTypes';
import { ToastProvider } from '../../../components/Toast';
import { SelectionToolbar } from '../cleanup/SelectionToolbar';
import { selectionIsCollapsed } from '../cleanup/useTextSelection';
import { STORY_RECORDING } from '../cleanup/storyRecording';
import { SpeakerActionsContext } from '../speakers/SpeakerActions';
import { CorrectButton } from './CorrectButton';
import { CorrectingProvider } from './CorrectingContext';
import { CorrectWaitNote } from './CorrectWaitNote';
import { LineEditor } from './LineEditor';

declare global {
  interface Window {
    // 'play' for each click that plays the line, 'page' for each page the editor replaced.
    startEvents?: string[];
  }
}

const log = (event: string) => (window.startEvents ??= []).push(event);
const recording = { id: STORY_RECORDING, segments: [] } as unknown as RecordingPage;
const nothing = () => undefined;

// Two lines as the transcript draws them (a click plays, the Correct button and the selection toolbar start a
// correction), inside the contexts the recording page gives them, for component tests.
export function CorrectStartStory({
  canCorrect = true,
  waitLabel = null,
  view = 'clean',
  text = 'I ran cube control rollout restart last night and the pods came back.',
}: {
  canCorrect?: boolean;
  waitLabel?: string | null;
  view?: CleanupViewName;
  text?: string;
}) {
  const transcript = useRef<HTMLDivElement>(null);
  const line = view === 'raw' ? 'raw' : 'clean';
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
          waitLabel={waitLabel}
          view={view}
          replacePage={() => log('page')}
        >
          <CorrectWaitNote />
          <div id="transcript" ref={transcript}>
            <p
              data-testid="row"
              onClick={() => {
                if (selectionIsCollapsed()) log('play');
              }}
            >
              <LineEditor index={3} view={line} text={text}>
                <CorrectButton index={3} view={line}>
                  <span
                    id="line"
                    data-line-index={3}
                    data-line-view={line}
                    data-line-length={text.length}
                  >
                    {text}
                  </span>
                </CorrectButton>
              </LineEditor>
            </p>
            <p>The health check still fails on the second node.</p>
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
