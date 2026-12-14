import { useMemo, useRef, useState, type RefObject } from 'react';
import { vocabularyApi } from '../../../api/vocabulary';
import { useToast } from '../../../components/Toast';
import { CopyIcon, FileIcon, PencilIcon, PlusIcon } from '../../../components/icons';
import { focusRowOf } from '../correct/CorrectButton';
import { useCorrecting } from '../correct/CorrectingContext';
import { cleanupTestIds } from './testIds';
import { useTextSelection } from './useTextSelection';
import { WriteAsDialog } from './WriteAsDialog';

type LineSpan = { index: number; start: number; end: number; line: HTMLElement };

// The text nodes that are the line's own words: not the vocabulary card an open fix shows, nor the "kept raw" label.
function ownTextNodes(line: HTMLElement): Text[] {
  const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      node.parentElement?.closest('[role="tooltip"], [data-not-line-text]')
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  });
  const nodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node as Text);
  return nodes;
}

// The words selected, as a span of the one line they start in (the line element says which line it is), or null when the
// selection doesn't start in a line of `view`. A selection that runs on into the next line stops at the end of the first.
function lineSpanOf(view: string): LineSpan | null {
  const selection = document.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const from = range.startContainer;
  const line = (from instanceof Element ? from : from.parentElement)?.closest<HTMLElement>(
    '[data-line-index]',
  );
  if (!line || line.dataset.lineView !== view) return null;
  const nodes = ownTextNodes(line);
  const text = nodes.map((n) => n.data).join('');
  // How many of the line's own characters come before a point of the document.
  const before = (node: Node, offset: number): number => {
    const upTo = document.createRange();
    upTo.setStart(line, 0);
    upTo.setEnd(node, offset);
    let total = 0;
    for (const t of nodes) {
      if (t === node) return total + offset;
      if (upTo.comparePoint(t, t.length) === 0) total += t.length;
    }
    return total;
  };
  let start = before(from, range.startOffset);
  let end = line.contains(range.endContainer)
    ? before(range.endContainer, range.endOffset)
    : text.length;
  // Space at the ends of the selection isn't part of the words.
  while (start < end && /\s/u.test(text[start])) start++;
  while (end > start && /\s/u.test(text[end - 1])) end--;
  return end > start ? { index: Number(line.dataset.lineIndex), start, end, line } : null;
}

export type SelectionToolbarProps = {
  recordingId: string;
  isAdmin: boolean;
  // The element holding the transcript text; the toolbar follows a text selection made inside it.
  containerRef: RefObject<HTMLElement | null>;
};

// The toolbar over a selected word or phrase: Correct (where a line can be corrected), Copy, Add to vocabulary, and
// Always write as… (which opens WriteAsDialog).
export function SelectionToolbar({ recordingId, isAdmin, containerRef }: SelectionToolbarProps) {
  const toolbar = useRef<HTMLDivElement>(null);
  const { selection, clear } = useTextSelection(containerRef, [toolbar]);
  const toast = useToast();
  const { canCorrect, waitLabel, view, startFromSelection } = useCorrecting();
  // Correct is offered only for words inside one line of the Clean or Raw view, and not while clean-up runs (S6).
  const correct = useMemo(
    () =>
      selection && canCorrect && waitLabel === null && view !== 'changes' ? lineSpanOf(view) : null,
    // The selection object is new on every read of the page's selection.
    [selection, canCorrect, waitLabel, view],
  );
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
          {correct && (
            <button
              type="button"
              className="btn-ghost gap-1.5 border-0"
              onClick={() => {
                clear();
                focusRowOf(correct.line);
                startFromSelection(correct.index, correct.start, correct.end);
              }}
            >
              <PencilIcon /> Correct
            </button>
          )}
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
