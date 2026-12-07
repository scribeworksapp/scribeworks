// SCR-861 parity slot (speakers): this file's screen names and scenarios, spread into screenNames.ts and scenarios.ts.
import type { Scenario } from '../scenarios';

// Add a screen as a name here plus its entry below.
export const names = [] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {};
