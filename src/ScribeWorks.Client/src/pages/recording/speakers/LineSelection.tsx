import { createContext, useContext } from 'react';

// Which lines are ticked, by segment index (never array position).
export type LineSelectionValue = {
  // Checkboxes and the bar exist only while speakers are done.
  enabled: boolean;
  // The ticked indexes, in the order the lines are shown.
  selected: number[];
  isSelected: (index: number) => boolean;
  // A tick; with shift, every line from the last ticked one to this one.
  toggle: (index: number, range: boolean) => void;
  clear: () => void;
};

export const LineSelectionContext = createContext<LineSelectionValue | null>(null);

export function useLineSelection(): LineSelectionValue {
  const value = useContext(LineSelectionContext);
  if (value === null) throw new Error('useLineSelection needs a LineSelectionProvider above it');
  return value;
}
