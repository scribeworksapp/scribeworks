import { names as again, scenarios as againScenarios } from './again';
import { names as leaves, scenarios as leavesScenarios } from './leaves';
import { names as list, scenarios as listScenarios } from './list';
import { names as page, scenarios as pageScenarios } from './page';
import { names as picker, scenarios as pickerScenarios } from './picker';
import { names as settings, scenarios as settingsScenarios } from './settings';

// SCR-1557: one module per phone task, so no two tasks edit the same file. scenarios.ts and screenNames.ts import this.
export const names = [...settings, ...picker, ...list, ...page, ...again, ...leaves] as const;

export const scenarios = {
  ...settingsScenarios,
  ...pickerScenarios,
  ...listScenarios,
  ...pageScenarios,
  ...againScenarios,
  ...leavesScenarios,
};
