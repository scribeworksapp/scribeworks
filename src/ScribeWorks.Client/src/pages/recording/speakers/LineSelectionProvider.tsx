import type { ReactNode } from 'react';

// TODO: hold which lines are ticked, for the checkboxes and the selection bar.
export function LineSelectionProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
