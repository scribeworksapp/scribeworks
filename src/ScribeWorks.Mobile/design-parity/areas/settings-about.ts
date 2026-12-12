import type { Scenario } from '../scenario';

// The About & help group: its scenarios are written here.
export const names = [] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {};
