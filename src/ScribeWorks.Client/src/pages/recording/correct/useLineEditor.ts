import { useCallback, useContext, useState } from 'react';
import { correctionsApi, LineChangedError } from '../../../api/corrections';
import type { CorrectionViewName } from '../../../api/correctionsTypes';
import { SpeakerActionsContext } from '../speakers/SpeakerActions';
import { useCorrecting } from './CorrectingContext';

// The answer to a correction that changed nothing: the server wrote nothing and there is nothing to undo.
const NOTHING_CHANGED = '00000000-0000-0000-0000-000000000000';

export type LineEditorState =
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'failed' }
  | { kind: 'changed'; currentText: string };

// The state of one open line editor (W8): the text in the box, what the server last said about it, and the commands.
export function useLineEditor(index: number, view: CorrectionViewName, shownText: string) {
  const { cancel, emitSaved, replacePage } = useCorrecting();
  const actions = useContext(SpeakerActionsContext);
  const [text, setText] = useState(shownText);
  const [state, setState] = useState<LineEditorState>({ kind: 'idle' });
  // The line as the server should find it: what the person saw, or what it said after a conflict (Save mine).
  const [expected, setExpected] = useState(shownText);

  const segment = actions?.recording.segments.find((s) => s.index === index);
  const recordingId = actions?.recording.id;
  const playClip = actions?.playClip;

  const change = useCallback((value: string) => {
    setText(value.replace(/[\r\n]+/g, ' '));
    setState((now) => (now.kind === 'failed' ? { kind: 'idle' } : now));
  }, []);

  const save = useCallback(async () => {
    if (recordingId === undefined || state.kind === 'saving') return;
    setState({ kind: 'saving' });
    try {
      const result = await correctionsApi.correct(recordingId, index, {
        view,
        text,
        expectedText: expected,
      });
      if (result.correctionId === NOTHING_CHANGED) {
        cancel();
        return;
      }
      replacePage(result.page);
      emitSaved(result);
    } catch (error) {
      if (error instanceof LineChangedError) {
        setExpected(error.currentText);
        setState({ kind: 'changed', currentText: error.currentText });
      } else setState({ kind: 'failed' });
    }
  }, [recordingId, state.kind, index, view, text, expected, cancel, replacePage, emitSaved]);

  const playLine = useCallback(() => {
    if (segment && playClip) playClip(segment.startMs, segment.endMs);
  }, [segment, playClip]);

  return { text, state, change, save, cancel, playLine, canPlay: segment !== undefined };
}
