import type { Scenario } from '../scenario';

// The Recording group's recording-start section: its scenarios are written here.
export const names = [] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {};
