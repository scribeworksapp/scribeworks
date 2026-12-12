import type { Scenario } from '../scenario';

// Settings search: its scenarios are written here.
export const names = [] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {};
