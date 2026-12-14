import type { ReactNode } from 'react';
import type { CorrectionViewName } from '../../../api/correctionsTypes';

// Wraps one line of the transcript as the person reads it (the raw line's text, or one clean sentence). While
// useCorrecting().editing is this line in this view it shows the box the line becomes (W8) in its place; otherwise it
// shows the line it was given. A clean sentence sits inside a <p>, so the box must be built from phrasing elements
// (spans shown as blocks, a textarea, buttons).
// TODO: replace this stub, which shows the line unchanged, with the editor itself.
export function LineEditor(props: {
  index: number;
  view: CorrectionViewName;
  text: string;
  children: ReactNode;
}) {
  return <>{props.children}</>;
}
