import type { Scenario } from '../scenario';

// No scenarios yet: a wave 1 task adds its names and scenarios here.
export const names = [] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {};
