import type { Scenario } from '../scenario';

// The wizard's Welcome step: its scenarios are written here.
export const names = [] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {};
