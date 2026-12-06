import { useLineSelection } from './LineSelection';
import { testIds } from './testIds';

// The tick box at the start of a line. index is the segment's index. It shows on hover or focus, and always once a line is ticked.
export function LineCheckbox({ index }: { index: number }) {
  const { enabled, selected, isSelected, toggle } = useLineSelection();
  if (!enabled) return <span data-testid={testIds.lineCheckbox} data-index={index} hidden />;
  const checked = isSelected(index);
  const visible = selected.length > 0 ? 'opacity-100' : 'opacity-0';
  return (
    <span className="flex w-8 flex-none items-center justify-center">
      <input
        type="checkbox"
        data-testid={testIds.lineCheckbox}
        data-index={index}
        aria-label={`Select line ${index}`}
        checked={checked}
        onChange={() => undefined}
        onClick={(event) => toggle(index, event.shiftKey)}
        className={`h-4 w-4 cursor-pointer accent-signal focus:opacity-100 [li:hover_&]:opacity-100 ${visible}`}
      />
    </span>
  );
}
