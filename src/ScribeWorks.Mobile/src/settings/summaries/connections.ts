import type { GroupSummary } from '../registry';

// TODO: say what this group holds now (its one-line summary) and when it needs action.
export function useConnectionsSummary(): GroupSummary {
  return { text: '', needsAction: false };
}
