import type { HostEnv } from '../../lockedSync/host';
import type { HeadStartRules } from './HeadStartRules';

export interface FakeHeadStartRules extends HeadStartRules {
  set(may: boolean): void;
  started: HostEnv[];
  refreshes: number;
}

export function createFakeHeadStartRules(may = true): FakeHeadStartRules {
  let current = may;
  const fake: FakeHeadStartRules = {
    started: [],
    refreshes: 0,
    set: (next) => void (current = next),
    start(env) {
      fake.started.push(env);
      return () => undefined;
    },
    async refresh() {
      fake.refreshes++;
    },
    mayRun: () => current,
  };
  return fake;
}
