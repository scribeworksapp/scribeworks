import type { CardPermission } from './CardPermission';

export interface FakeCardPermission extends CardPermission {
  setEnabled(value: boolean): void;
  setWillAsk(value: boolean): void;
  askOnceCalls: number;
  openSettingsCalls: number;
}

export function createFakeCardPermission(
  initiallyEnabled = true,
  initiallyWillAsk = false,
): FakeCardPermission {
  let isEnabled = initiallyEnabled;
  let asks = initiallyWillAsk;
  const fake: FakeCardPermission = {
    askOnceCalls: 0,
    openSettingsCalls: 0,
    setEnabled: (value) => {
      isEnabled = value;
    },
    setWillAsk: (value) => {
      asks = value;
    },
    willAsk: async () => asks,
    enabled: async () => isEnabled,
    askOnce: async () => {
      fake.askOnceCalls++;
      asks = false;
      return isEnabled;
    },
    openSettings: async () => {
      fake.openSettingsCalls++;
    },
  };
  return fake;
}
