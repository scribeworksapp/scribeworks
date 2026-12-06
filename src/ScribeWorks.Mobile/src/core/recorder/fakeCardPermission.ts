import type { CardPermission } from './CardPermission';

export interface FakeCardPermission extends CardPermission {
  setEnabled(value: boolean): void;
  askOnceCalls: number;
  openSettingsCalls: number;
}

export function createFakeCardPermission(initiallyEnabled = true): FakeCardPermission {
  let isEnabled = initiallyEnabled;
  const fake: FakeCardPermission = {
    askOnceCalls: 0,
    openSettingsCalls: 0,
    setEnabled: (value) => {
      isEnabled = value;
    },
    enabled: async () => isEnabled,
    askOnce: async () => {
      fake.askOnceCalls++;
      return isEnabled;
    },
    openSettings: async () => {
      fake.openSettingsCalls++;
    },
  };
  return fake;
}
