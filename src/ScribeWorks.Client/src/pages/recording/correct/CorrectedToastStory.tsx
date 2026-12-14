import type { CorrectionResultView } from '../../../api/correctionsTypes';
import { CorrectedToast } from './CorrectedToast';
import { CorrectingProvider, useCorrecting } from './CorrectingContext';

declare global {
  interface Window {
    // The page ids the toast put on screen.
    toastPages?: string[];
  }
}

function Saver({ result }: { result: CorrectionResultView }) {
  const { emitSaved } = useCorrecting();
  return (
    <button type="button" onClick={() => emitSaved(result)}>
      Save a correction
    </button>
  );
}

// The toast inside the context the recording page gives it, with a button that stands in for a saved line.
export function CorrectedToastStory({ result }: { result: CorrectionResultView }) {
  return (
    <CorrectingProvider
      canCorrect
      waitLabel={null}
      view="clean"
      replacePage={(page) => (window.toastPages ??= []).push(page.id)}
    >
      <Saver result={result} />
      <CorrectedToast recordingId="rec-1" isAdmin={false} />
    </CorrectingProvider>
  );
}
