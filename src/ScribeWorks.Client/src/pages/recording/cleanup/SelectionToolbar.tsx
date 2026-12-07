import { useRef, useState, type RefObject } from 'react';
import { vocabularyApi } from '../../../api/vocabulary';
import { useToast } from '../../../components/Toast';
import { CopyIcon, FileIcon, PlusIcon } from '../../../components/icons';
import { cleanupTestIds } from './testIds';
import { useTextSelection } from './useTextSelection';
import { WriteAsDialog } from './WriteAsDialog';

export type SelectionToolbarProps = {
  recordingId: string;
  isAdmin: boolean;
  // The element holding the transcript text; the toolbar follows a text selection made inside it.
  containerRef: RefObject<HTMLElement | null>;
};

// The toolbar over a selected word or phrase: Copy, Add to vocabulary, and Always write as… (which opens WriteAsDialog).
export function SelectionToolbar({ recordingId, isAdmin, containerRef }: SelectionToolbarProps) {
  const toolbar = useRef<HTMLDivElement>(null);
  const { selection, clear } = useTextSelection(containerRef, [toolbar]);
  const toast = useToast();
  // The selection the dialog was opened for; the dialog outlives the on-page selection.
  const [writeAs, setWriteAs] = useState<{
    text: string;
    anchor: { top: number; left: number };
    from: HTMLElement | null;
  } | null>(null);

  // Where focus returns when the selection was not inside a focusable element (a Clean sentence with fixes): the
  // transcript itself, made focusable without joining the tab order.
  function transcriptFocusTarget(): HTMLElement | null {
    const container = containerRef.current;
    if (container && !container.hasAttribute('tabindex')) container.setAttribute('tabindex', '-1');
    return container;
  }

  async function copy(text: string) {
    clear();
    try {
      await navigator.clipboard.writeText(text);
      toast.show({ message: 'Copied.' });
    } catch {
      toast.show({ message: 'Could not copy. Your browser blocked it.' });
    }
  }

  async function add(text: string) {
    clear();
    try {
      const result = await vocabularyApi.add({
        list: 'mine',
        writeAs: text,
        heardAs: [],
        note: null,
        source: 'transcript',
        fromRecordingId: recordingId,
        cleanUpRecordingIds: [],
      });
      toast.show({ message: result.toastLabel });
    } catch (e) {
      toast.show({ message: e instanceof Error ? e.message : 'Could not add the word.' });
    }
  }

  return (
    <>
      {selection && writeAs === null && (
        <div
          ref={toolbar}
          role="toolbar"
          aria-label="Selected text"
          data-testid={cleanupTestIds.selectionToolbar}
          style={{ position: 'fixed', top: selection.top + 8, left: selection.left }}
          className="panel z-40 flex overflow-hidden shadow-lg"
          // Keep the text selected while a button is pressed.
          onMouseDown={(e) => e.preventDefault()}
        >
          <button
            type="button"
            className="btn-ghost gap-1.5 border-0"
            onClick={() => void copy(selection.text)}
          >
            <CopyIcon /> Copy
          </button>
          <button
            type="button"
            className="btn-ghost gap-1.5 border-0"
            onClick={() => void add(selection.text)}
          >
            <PlusIcon /> Add to vocabulary
          </button>
          <button
            type="button"
            className="btn-ghost gap-1.5 border-0"
            onClick={() => {
              const node = document.getSelection()?.anchorNode;
              const from = (
                node instanceof Element ? node : node?.parentElement
              )?.closest<HTMLElement>('[tabindex]');
              setWriteAs({
                text: selection.text,
                anchor: { top: selection.top, left: selection.left },
                from: from ?? transcriptFocusTarget(),
              });
              clear();
            }}
          >
            <FileIcon /> Always write as…
          </button>
        </div>
      )}
      {writeAs !== null && (
        <WriteAsDialog
          recordingId={recordingId}
          isAdmin={isAdmin}
          heardAs={writeAs.text}
          anchor={writeAs.anchor}
          returnFocusTo={writeAs.from}
          onClose={() => setWriteAs(null)}
          onSaved={(result) => {
            setWriteAs(null);
            toast.show({ message: result.toastLabel });
          }}
        />
      )}
    </>
  );
}
