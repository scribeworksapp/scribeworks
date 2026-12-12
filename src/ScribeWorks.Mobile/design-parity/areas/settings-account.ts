import type { Scenario } from '../scenario';

// The Account & server group's account section: its scenarios are written here.
export const names = [] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {};
