import type { AddTileResult } from '../../../modules/lock-card';
import type { LockStartReadiness, LockStartSetup } from './LockStartSetup';

export interface FakeLockStartSetup extends LockStartSetup {
  setReadiness(readiness: LockStartReadiness): void;
  calls: {
    setEnabled: boolean[];
    requestMic: number;
    requestCards: number;
    requestAddTile: number;
    setRecordEntry: boolean[];
    openButtonSettings: number;
  };
  // The next call to this method rejects with the error, once.
  failNext(method: 'setRecordEntry' | 'openButtonSettings', error: Error): void;
}

const initial: LockStartReadiness = {
  enabled: false,
  supported: true,
  tileAdded: false,
  recordEntry: false,
  mic: 'allowed',
  cards: true,
  platform: 'android',
  maker: 'other',
  actionButton: null,
};

export function createFakeLockStartSetup(
  start: Partial<LockStartReadiness> = {},
): FakeLockStartSetup {
  let state: LockStartReadiness = { ...initial, ...start };
  const failures = new Map<'setRecordEntry' | 'openButtonSettings', Error>();
  const guard = (method: 'setRecordEntry' | 'openButtonSettings') => {
    const error = failures.get(method);
    if (error) {
      failures.delete(method);
      throw error;
    }
  };
  const fake: FakeLockStartSetup = {
    calls: {
      setEnabled: [],
      requestMic: 0,
      requestCards: 0,
      requestAddTile: 0,
      setRecordEntry: [],
      openButtonSettings: 0,
    },
    failNext(method, error) {
      failures.set(method, error);
    },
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
    async setRecordEntry(enabled) {
      fake.calls.setRecordEntry.push(enabled);
      guard('setRecordEntry');
      state = { ...state, recordEntry: enabled };
    },
    async openButtonSettings() {
      fake.calls.openButtonSettings++;
      guard('openButtonSettings');
    },
  };
  return fake;
}
