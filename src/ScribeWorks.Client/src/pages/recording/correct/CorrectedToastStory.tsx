import type { CorrectionResultView } from '../../../api/correctionsTypes';
import { CorrectedToast } from './CorrectedToast';
import { CorrectingProvider, useCorrecting } from './CorrectingContext';

declare global {
  interface Window {
    // The page ids the toast put on screen.
    toastPages?: string[];
  }
}

function Saver({ result, removed = false }: { result: CorrectionResultView; removed?: boolean }) {
  const { emitSaved } = useCorrecting();
  return (
    <button type="button" onClick={() => emitSaved(result, { removed })}>
      Save a correction
    </button>
  );
}

// The toast inside the context the recording page gives it, with a button that stands in for a saved line.
export function CorrectedToastStory({
  result,
  removed = false,
}: {
  result: CorrectionResultView;
  removed?: boolean;
}) {
  return (
    <CorrectingProvider
      canCorrect
      waitLabel={null}
      view="clean"
      replacePage={(page) => (window.toastPages ??= []).push(page.id)}
    >
      <Saver result={result} removed={removed} />
      <CorrectedToast recordingId="rec-1" isAdmin={false} />
    </CorrectingProvider>
  );
}
