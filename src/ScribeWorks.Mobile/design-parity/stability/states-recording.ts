import type { Scenario } from '../scenario';

// The recording lane's sweeps over states (?live= is a state, not only a number). Names start `stab-states-recording-`.
export const scenarios: Record<string, Scenario> = {};
