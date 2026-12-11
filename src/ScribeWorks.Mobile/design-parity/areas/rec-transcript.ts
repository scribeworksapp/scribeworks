import type { Scenario } from '../scenario';

export const names = [] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {};
