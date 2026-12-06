import { useSearchParams } from 'react-router-dom';
import type { CleanupView, CleanupViewName } from '../../../api/cleanupTypes';

const names: CleanupViewName[] = ['clean', 'changes', 'raw'];

export type CleanupViewState = {
  view: CleanupViewName;
  setView: (view: CleanupViewName) => void;
  // Clean and Changes can be chosen only while there is clean text to show.
  hasCleanText: boolean;
};

// The transcript view the page shows, kept in ?view= so a link and a reload keep it. With no ?view= it is the
// person's open-in setting when there is clean text, and raw otherwise. A ?view= of clean or changes with no clean
// text shows raw.
export function useCleanupView(cleanup: CleanupView): CleanupViewState {
  const [params, setParams] = useSearchParams();
  const hasCleanText = cleanup.state === 'ready' || cleanup.state === 'partial';
  const asked = names.find((name) => name === params.get('view'));
  const view: CleanupViewName =
    asked !== undefined
      ? asked !== 'raw' && !hasCleanText
        ? 'raw'
        : asked
      : cleanup.openIn === 'clean' && hasCleanText
        ? 'clean'
        : 'raw';
  const setView = (next: CleanupViewName) =>
    setParams(
      (current) => {
        const copy = new URLSearchParams(current);
        copy.set('view', next);
        return copy;
      },
      { replace: true },
    );
  return { view, setView, hasCleanText };
}
