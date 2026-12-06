import type { RefObject } from 'react';
import { cleanupTestIds } from './testIds';

export type SelectionToolbarProps = {
  recordingId: string;
  isAdmin: boolean;
  // The element holding the transcript text; the toolbar follows a text selection made inside it.
  containerRef: RefObject<HTMLElement | null>;
};

// TODO: the toolbar over a selected word or phrase: Add to vocabulary and Write as (it renders WriteAsDialog itself).
export function SelectionToolbar(props: SelectionToolbarProps) {
  void props;
  return <div data-testid={cleanupTestIds.selectionToolbar} hidden />;
}
