import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import type { CorrectionViewName } from '../../../api/correctionsTypes';
import { useCorrecting } from './CorrectingContext';
import { useLineEditor } from './useLineEditor';

type Props = { index: number; view: CorrectionViewName; text: string };

// The box the line becomes (W8, S1 to S4). A clean sentence sits inside a <p>, so it is built from phrasing elements
// only: spans shown as blocks, a textarea and buttons.
function Box({ index, view, text: shownText }: Props) {
  const { editing } = useCorrecting();
  const { text, state, change, save, cancel, playLine, canPlay } = useLineEditor(
    index,
    view,
    shownText,
  );
  const area = useRef<HTMLTextAreaElement>(null);
  const saving = state.kind === 'saving';
  const empty = text.trim() === '';

  // Opens with the selection kept, so typing replaces the selected words; a whole line (start equal to end) puts the
  // caret at its end.
  useLayoutEffect(() => {
    const element = area.current;
    if (!element || !editing) return;
    element.focus();
    const whole = editing.start === editing.end;
    const start = whole ? shownText.length : editing.start;
    const end = whole ? shownText.length : editing.end;
    element.setSelectionRange(start, end);
    // Only when the box opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const element = area.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${element.scrollHeight}px`;
  }, [text]);

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      cancel();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (!event.shiftKey) void save();
    }
  };

  const saveLabel =
    state.kind === 'failed'
      ? 'Try again'
      : state.kind === 'changed'
        ? 'Save mine'
        : empty
          ? 'Remove line'
          : 'Save';
  const message =
    state.kind === 'saving' ? (
      'Saving…'
    ) : state.kind === 'failed' ? (
      <span className="text-danger">Couldn&apos;t save. Your text is still here.</span>
    ) : empty ? (
      'Saving removes this line'
    ) : null;

  return (
    <span
      data-testid="line-editor"
      className="my-1 block rounded-lg border border-edge-strong bg-panel p-3"
    >
      <textarea
        ref={area}
        rows={1}
        aria-label="Correct this line"
        placeholder="Nothing was said here"
        className="block w-full resize-none bg-transparent text-ink outline-none"
        value={text}
        readOnly={saving}
        onChange={(event) => change(event.target.value)}
        onKeyDown={onKeyDown}
      />
      {state.kind === 'changed' && (
        <span role="alert" className="mt-2 block text-meta text-ink-muted">
          This line changed while you were editing. It now says: “{state.currentText}”
        </span>
      )}
      <span role="status" className="mt-1 block min-h-5 text-meta text-ink-muted">
        {message}
      </span>
      <span className="mt-2 flex items-center gap-2">
        {canPlay && (
          <button type="button" className="btn-ghost" onClick={playLine}>
            Play line
          </button>
        )}
        <span className="flex-1" />
        <button type="button" className="btn-ghost" onClick={cancel}>
          Cancel <kbd>Esc</kbd>
        </button>
        <button type="button" className="btn-signal" disabled={saving} onClick={() => void save()}>
          {saveLabel} <kbd>↵</kbd>
        </button>
      </span>
    </span>
  );
}

// Wraps one line of the transcript as the person reads it (the raw line's text, or one clean sentence). While
// useCorrecting().editing is this line in this view it shows the box in its place; otherwise the line it was given.
export function LineEditor(props: Props & { children: ReactNode }) {
  const { editing } = useCorrecting();
  if (editing?.index !== props.index || editing.view !== props.view) return <>{props.children}</>;
  return <Box index={props.index} view={props.view} text={props.text} />;
}
