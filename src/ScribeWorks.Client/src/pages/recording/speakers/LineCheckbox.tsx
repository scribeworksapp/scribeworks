import { testIds } from './testIds';

// TODO: the tick box at the start of a line. index is the segment's index.
export function LineCheckbox({ index }: { index: number }) {
  return <span data-testid={testIds.lineCheckbox} data-index={index} />;
}
