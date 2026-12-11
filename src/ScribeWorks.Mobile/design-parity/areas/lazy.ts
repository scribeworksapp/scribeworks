// screens.spec.ts imports the area files in plain Node, where the app's modules cannot load: seeds.ts (the screens and
// every seed helper) is imported when a scenario is seeded, never at the top level.
import { createElement, type ComponentType } from 'react';
import type { Services } from '../../src/services/Services';
import type { Scenario } from '../scenario';

type Seeds = typeof import('../seeds');
let seeds: Seeds | undefined;
const load = async () => (seeds ??= await import('../seeds'));

type FromSeeds<T> = (s: Seeds) => T;

interface Definition extends Omit<Scenario, 'Screen' | 'seed' | 'after'> {
  screen: FromSeeds<ComponentType>;
  seed?: FromSeeds<() => Promise<Partial<Services>>>;
  after?: FromSeeds<() => Promise<void>>;
}

export function scenario({ screen, seed, after, ...rest }: Definition): Scenario {
  return {
    ...rest,
    Screen: () => createElement(screen(seeds!)),
    seed: async () => (seed ? seed(await load())() : (await load(), {})),
    after: after ? async () => after(await load())() : undefined,
  };
}
