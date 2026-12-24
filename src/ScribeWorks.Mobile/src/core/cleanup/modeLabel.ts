import type { CleanupView } from './types';

// The label of the mode the server calls the default (or the one it names). A mode this build doesn't know has the
// id 'unknown', so the server's own flag on the list picks it out and its label is what shows.
export function modeLabelFor(
  modes: { id: CleanupView['defaultMode']; label: string; isDefault?: boolean }[],
  shown: CleanupView['defaultMode'],
): string | undefined {
  return shown === 'unknown'
    ? modes.find((m) => m.isDefault)?.label
    : modes.find((m) => m.id === shown)?.label;
}
