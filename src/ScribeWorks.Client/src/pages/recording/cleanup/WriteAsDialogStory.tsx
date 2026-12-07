import { useState } from 'react';
import type { StubRoute } from '../../../test-support/stubContract';
import { stubVocabulary } from './cleanupStubs';
import { WriteAsDialog } from './WriteAsDialog';
import { STORY_RECORDING } from './storyRecording';

// Mounts the dialog for its component test, with the vocabulary routes answered by the golden files.
export function WriteAsDialogStory({
  isAdmin,
  routes,
}: {
  isAdmin: boolean;
  routes?: Record<string, StubRoute>;
}) {
  useState(() => stubVocabulary(routes));
  const [state, setState] = useState('open');
  return (
    <>
      <output aria-label="state">{state}</output>
      {state === 'open' && (
        <WriteAsDialog
          recordingId={STORY_RECORDING}
          isAdmin={isAdmin}
          heardAs="cube control"
          anchor={{ top: 120, left: 40 }}
          onClose={() => setState('closed')}
          onSaved={(result) => setState(`saved: ${result.toastLabel}`)}
        />
      )}
    </>
  );
}
