import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import type { CorrectionViewName } from '../../../api/correctionsTypes';
import { PlayIcon } from '../../../components/icons';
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
  // The server removes a line whose text has no letter or digit (D25).
  const empty = !/[\p{L}\p{Nd}]/u.test(text);

  // Opens with the selection kept, so typing replaces the selected words; a whole line (start equal to end) puts the
  // caret at its end.
  useLayoutEffect(() => {
    const element = area.current;
    if (!element || !editing) return;
    // Focus goes back to where it was when the box closes.
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    element.focus();
    const whole = editing.start === editing.end;
    const start = whole ? shownText.length : editing.start;
    const end = whole ? shownText.length : editing.end;
    element.setSelectionRange(start, end);
    return () => {
      if (before?.isConnected) before.focus();
    };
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
    // The Enter that confirms an IME conversion is not a save (keyCode 229 is Safari's way of saying so).
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === 'Enter' && state.kind === 'removed') {
      event.preventDefault();
      return;
    }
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
    // A click inside the box must not reach the line's own click (the raw row seeks and plays).
    <span
      data-testid="line-editor"
      className="my-1 block rounded-lg border border-signal bg-panel p-3 ring-1 ring-signal"
      onClick={(event) => event.stopPropagation()}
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
        <span role="alert" className="mt-2 block rounded-lg bg-wait-soft p-3 text-meta text-wait">
          This line changed while you were editing. It now says: “{state.currentText}”
        </span>
      )}
      {state.kind === 'removed' && (
        <span role="alert" className="mt-2 block rounded-lg bg-wait-soft p-3 text-meta text-wait">
          {view === 'raw'
            ? 'This line was removed while you were editing.'
            : 'This line changed while you were editing.'}
        </span>
      )}
      <span role="status" className="mt-1 block min-h-5 text-meta text-ink-muted">
        {message}
      </span>
      <span className="mt-2 flex items-center gap-2">
        {canPlay && (
          <button
            type="button"
            className="btn-ghost"
            onClick={() => {
              playLine();
              area.current?.focus();
            }}
          >
            <PlayIcon size={14} /> Play line
          </button>
        )}
        <span className="flex-1" />
        <button type="button" className="btn-ghost" onClick={cancel}>
          Cancel <kbd>Esc</kbd>
        </button>
        {state.kind !== 'removed' && (
          <button
            type="button"
            className="btn-signal"
            disabled={saving}
            onClick={() => void save()}
          >
            {saveLabel} <kbd>↵</kbd>
          </button>
        )}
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
