import { testIds } from './testIds';

// TODO: the bar for moving the ticked lines to a speaker.
export function SelectionBar() {
  return <div data-testid={testIds.selectionBar} className="contents" />;
}
