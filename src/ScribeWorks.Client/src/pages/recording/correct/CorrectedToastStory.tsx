import type { CorrectionResultView } from '../../../api/correctionsTypes';
import { CorrectedToast } from './CorrectedToast';
import { CorrectingProvider, useCorrecting } from './CorrectingContext';

declare global {
  interface Window {
    // The page ids the toast put on screen.
    toastPages?: string[];
  }
}

function Saver({
  result,
  removed,
  label,
}: {
  result: CorrectionResultView;
  removed: boolean;
  label: string;
}) {
  const { emitSaved } = useCorrecting();
  return (
    <button type="button" onClick={() => emitSaved(result, { removed })}>
      {label}
    </button>
  );
}

// The toast inside the context the recording page gives it, with a button that stands in for a saved line.
export function CorrectedToastStory({
  result,
  removed = false,
  newer,
}: {
  result: CorrectionResultView;
  removed?: boolean;
  // A second, newer correction with its own id, saved by its own button.
  newer?: CorrectionResultView;
}) {
  return (
    <CorrectingProvider
      canCorrect
      waitLabel={null}
      view="clean"
      replacePage={(page) => (window.toastPages ??= []).push(page.id)}
    >
      <Saver result={result} removed={removed} label="Save a correction" />
      {newer && <Saver result={newer} removed={false} label="Save a newer correction" />}
      <CorrectedToast recordingId="rec-1" isAdmin={false} />
    </CorrectingProvider>
  );
}
