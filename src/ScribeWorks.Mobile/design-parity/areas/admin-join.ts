import type { Scenario } from '../scenario';

// The Who can join section and its wizard step: its scenarios are written here.
export const names = [] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {};
