import { useRef, useState } from 'react';
import { ToastProvider } from '../../../components/Toast';
import { stubVocabulary } from './cleanupStubs';
import { SelectionToolbar } from './SelectionToolbar';
import { STORY_RECORDING } from './storyRecording';

// A transcript line, a line outside it, and the toolbar, for the component test.
export function SelectionToolbarStory({ isAdmin = false }: { isAdmin?: boolean }) {
  useState(() => stubVocabulary());
  const transcript = useRef<HTMLDivElement>(null);
  return (
    <ToastProvider>
      <p id="outside">Not part of the transcript.</p>
      <div ref={transcript} id="transcript">
        And can someone fix the cube control config on the build box?
      </div>
      <SelectionToolbar recordingId={STORY_RECORDING} isAdmin={isAdmin} containerRef={transcript} />
    </ToastProvider>
  );
}
