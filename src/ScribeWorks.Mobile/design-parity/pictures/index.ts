import type { Scenario } from '../scenario';
import { scenarios as landing } from './landing';
import { scenarios as languages } from './languages';
import { scenarios as lock } from './lock';
import { scenarios as phone } from './phone';
import { scenarios as setup } from './setup';
import { scenarios as speakers } from './speakers';
import { scenarios as voice } from './voice';

// The picture scenes, joined to the scenario table by scenarios.ts the way the stab-* ones are, and never listed in
// screenNames (that would demand screenshot baselines). Each area file is owned by one task.
export const scenarios: Record<string, Scenario> = {
  ...setup,
  ...phone,
  ...languages,
  ...lock,
  ...speakers,
  ...voice,
  ...landing,
};
