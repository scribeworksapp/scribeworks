import type { Scenario } from '../scenario';

// The Finish setting up card on Recordings: its scenarios are written here.
export const names = [] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {};
