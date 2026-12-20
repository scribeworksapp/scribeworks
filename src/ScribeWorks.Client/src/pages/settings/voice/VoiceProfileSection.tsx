import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { getVoiceProfile } from '../../../api/voiceProfile';
import type { VoiceProfilePage } from '../../../api/voiceProfileTypes';
import { ConsentDialog } from './ConsentDialog';
import { DeleteProfileDialog } from './DeleteProfileDialog';
import { ProfileStatus } from './ProfileStatus';
import { ReadPassageFlow } from './ReadPassageFlow';
import { TestVoicePanel } from './TestVoicePanel';
import { initialVoiceFlow, voiceFlowReducer } from './voiceFlow';

// Settings > Voice profile. It loads the page and holds the steps (voiceFlow): consent and delete open as dialogs over
// the status, reading a passage replaces it, and the test sits below it.
export function VoiceProfileSection() {
  const [page, setPage] = useState<VoiceProfilePage | null>(null);
  const [failed, setFailed] = useState(false);
  const [flow, dispatch] = useReducer(voiceFlowReducer, initialVoiceFlow);
  const mounted = useRef(true);

  const load = useCallback(() => {
    getVoiceProfile().then(
      (next) => {
        if (mounted.current) setPage(next);
      },
      () => {
        if (mounted.current) setFailed(true);
      },
    );
  }, []);

  useEffect(() => {
    mounted.current = true;
    load();
    return () => {
      mounted.current = false;
    };
  }, [load]);

  if (failed) {
    return (
      <div className="grid gap-3">
        <p role="alert">Couldn't load your voice profile.</p>
        <div>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => {
              setFailed(false);
              load();
            }}
          >
            Try again
          </button>
        </div>
      </div>
    );
  }
  if (!page) return null;

  const done = (next: VoiceProfilePage, type: 'readDone' | 'deleteDone') => {
    setPage(next);
    dispatch({ type });
  };

  return (
    <div data-testid="voice-profile-section" data-state={page.state} className="grid gap-6">
      {flow.notice === 'deleted' && <p role="status">Voice profile deleted</p>}
      {flow.flow === 'read' && flow.consentId !== null ? (
        <ReadPassageFlow
          page={page}
          consentId={flow.consentId}
          onDone={(next) => done(next, 'readDone')}
          onClose={() => dispatch({ type: 'close' })}
        />
      ) : (
        <ProfileStatus
          page={page}
          onPage={setPage}
          onCreate={() => dispatch({ type: 'create' })}
          onTest={() => dispatch({ type: 'test' })}
          onRemake={() => dispatch({ type: 'remake' })}
          onReconsent={() => dispatch({ type: 'reconsent' })}
          onDelete={() => dispatch({ type: 'delete' })}
        />
      )}
      {flow.flow === 'test' && <TestVoicePanel onClose={() => dispatch({ type: 'close' })} />}
      {flow.flow === 'consent' && (
        <ConsentDialog
          consent={page.consent}
          shared={page.shared}
          onAgreed={(consentId) => dispatch({ type: 'agreed', consentId })}
          onClose={() => dispatch({ type: 'close' })}
        />
      )}
      {flow.flow === 'delete' && (
        <DeleteProfileDialog
          page={page}
          onDone={(next) => done(next, 'deleteDone')}
          onClose={() => dispatch({ type: 'close' })}
        />
      )}
    </div>
  );
}
