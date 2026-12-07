import type { AddTileResult } from '../../../modules/lock-card';
import type { LockStartReadiness, LockStartSetup } from './LockStartSetup';

export interface FakeLockStartSetup extends LockStartSetup {
  setReadiness(readiness: LockStartReadiness): void;
  calls: {
    setEnabled: boolean[];
    requestMic: number;
    requestCards: number;
    requestAddTile: number;
  };
}

const initial: LockStartReadiness = {
  enabled: false,
  supported: true,
  tileAdded: false,
  mic: 'allowed',
  cards: true,
  platform: 'android',
};

export function createFakeLockStartSetup(
  start: Partial<LockStartReadiness> = {},
): FakeLockStartSetup {
  let state: LockStartReadiness = { ...initial, ...start };
  const fake: FakeLockStartSetup = {
    calls: { setEnabled: [], requestMic: 0, requestCards: 0, requestAddTile: 0 },
    setReadiness(next) {
      state = { ...next };
    },
    async readiness() {
      return { ...state };
    },
    async setEnabled(enabled) {
      fake.calls.setEnabled.push(enabled);
      state = { ...state, enabled };
    },
    async requestMic() {
      fake.calls.requestMic++;
    },
    async requestCards() {
      fake.calls.requestCards++;
    },
    async requestAddTile(): Promise<AddTileResult> {
      fake.calls.requestAddTile++;
      state = { ...state, tileAdded: true };
      return 'added';
    },
  };
  return fake;
}
