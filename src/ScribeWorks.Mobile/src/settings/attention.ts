import { settingsGroups } from './registry';

// True when any group's summary needs action; the Settings tab shows a dot while it is. Every summary hook runs on
// every render, in registry order, so the hook count never changes.
export function useSettingsAttention(): boolean {
  let attention = false;
  for (const group of settingsGroups) {
    if (group.useSummary().needsAction) attention = true;
  }
  return attention;
}
