import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { CleanupViewName } from '../../../api/cleanupTypes';
import type { CorrectionResultView, CorrectionViewName } from '../../../api/correctionsTypes';
import type { RecordingPage } from '../../../api/recordingsTypes';

// The line being corrected. start and end are character offsets in the line as the person sees it in `view`; start equal
// to end means the whole line (hover Correct) rather than a selected span.
// What a save did besides change words: removed is true when the line was removed (see removesLine).
export type SavedInfo = { removed: boolean };

export type Editing = { index: number; view: CorrectionViewName; start: number; end: number };

export type Correcting = {
  // The person joined and this is their recording with audio on the server (RecordingPage.canCorrect).
  canCorrect: boolean;
  // While clean-up runs: why lines can't be corrected yet. Null otherwise.
  waitLabel: string | null;
  // The transcript tab that is open: Clean, Changes or Raw.
  view: CleanupViewName;
  // The line being corrected. Null once the tab changes or canCorrect turns false: the editor closes.
  editing: Editing | null;
  startFromSelection: (index: number, start: number, end: number) => void;
  startFromLine: (index: number) => void;
  cancel: () => void;
  // Calls the listener after each saved correction or undo; returns the function that stops it.
  onSaved: (listener: (result: CorrectionResultView, saved: SavedInfo) => void) => () => void;
  // A save (or an undo) calls this with the server's answer: it tells every listener. It does not close an editor: the
  // editor that saved closes itself, so a line the person opened meanwhile stays open.
  emitSaved: (result: CorrectionResultView, saved: SavedInfo) => void;
  // Puts the page the server answered with on screen, in place of the one the person had.
  replacePage: (page: RecordingPage) => void;
};

// Outside a provider (a story or a spec of one piece) nothing can be corrected.
const nothing: Correcting = {
  canCorrect: false,
  waitLabel: null,
  view: 'raw',
  editing: null,
  startFromSelection: () => undefined,
  startFromLine: () => undefined,
  cancel: () => undefined,
  onSaved: () => () => undefined,
  emitSaved: () => undefined,
  replacePage: () => undefined,
};

const CorrectingContext = createContext<Correcting>(nothing);

export const useCorrecting = (): Correcting => useContext(CorrectingContext);

type Props = {
  canCorrect: boolean;
  waitLabel: string | null;
  view: CleanupViewName;
  replacePage: (page: RecordingPage) => void;
  children: ReactNode;
};

export function CorrectingProvider({ canCorrect, waitLabel, view, replacePage, children }: Props) {
  const [open, setOpen] = useState<Editing | null>(null);
  // Changing the tab, or losing the right to correct, closes the editor for good: it must not come back with a stale line
  // when the person returns.
  const [seen, setSeen] = useState({ view, canCorrect });
  if (seen.view !== view || seen.canCorrect !== canCorrect) {
    setSeen({ view, canCorrect });
    setOpen(null);
  }
  const listeners = useRef(new Set<(result: CorrectionResultView, saved: SavedInfo) => void>());

  const startFromSelection = useCallback(
    (index: number, start: number, end: number) => {
      if (canCorrect && view !== 'changes') setOpen({ index, view, start, end });
    },
    [canCorrect, view],
  );
  const startFromLine = useCallback(
    (index: number) => startFromSelection(index, 0, 0),
    [startFromSelection],
  );
  const cancel = useCallback(() => setOpen(null), []);
  const onSaved = useCallback(
    (listener: (result: CorrectionResultView, saved: SavedInfo) => void) => {
      listeners.current.add(listener);
      return () => {
        listeners.current.delete(listener);
      };
    },
    [],
  );
  const emitSaved = useCallback((result: CorrectionResultView, saved: SavedInfo) => {
    for (const listener of [...listeners.current]) listener(result, saved);
  }, []);

  const value = useMemo<Correcting>(
    () => ({
      canCorrect,
      waitLabel,
      view,
      editing: open,
      startFromSelection,
      startFromLine,
      cancel,
      onSaved,
      emitSaved,
      replacePage,
    }),
    [
      canCorrect,
      waitLabel,
      view,
      open,
      startFromSelection,
      startFromLine,
      cancel,
      onSaved,
      emitSaved,
      replacePage,
    ],
  );
  return <CorrectingContext.Provider value={value}>{children}</CorrectingContext.Provider>;
}
