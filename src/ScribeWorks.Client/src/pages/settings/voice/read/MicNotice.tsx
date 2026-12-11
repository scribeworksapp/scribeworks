import type { MicState } from '../useMicChunk';
import { micDeniedMessage, micUnsupportedMessage } from './readSteps';

// What to say when the microphone can't be used; null when it can.
export function MicNotice({ state, onTryAgain }: { state: MicState; onTryAgain: () => void }) {
  if (state === 'unsupported') return <p role="alert">{micUnsupportedMessage}</p>;
  if (state !== 'denied') return null;
  return (
    <div role="alert" className="grid gap-2">
      <p>{micDeniedMessage}</p>
      <div>
        <button type="button" className="btn-ghost" onClick={onTryAgain}>
          Try again
        </button>
      </div>
    </div>
  );
}
