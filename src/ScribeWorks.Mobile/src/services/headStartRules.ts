import type { LockCardNative } from '../../modules/lock-card';
import type { HeadStartRules } from '../core/headStart/HeadStartRules';
import type { HeadStartSettings } from '../core/headStart/HeadStartSettings';
import type { StoredLockedSyncSettings } from '../lockedSync/storedLockedSyncSettings';
import type { ModelStore } from '../core/transcribe/ModelStore';
import type { PowerPolicy } from '../core/transcribe/PowerPolicy';
import type { ThermalPolicy } from '../core/transcribe/ThermalPolicy';

export interface HeadStartRulesDeps {
  lockCard: LockCardNative;
  settings: HeadStartSettings;
  lockedSyncSettings: StoredLockedSyncSettings;
  models: ModelStore;
  power: PowerPolicy;
  thermal: ThermalPolicy;
  // Null when the phone does not say.
  ramBytes: number | null;
  // True when a recording made now would be transcribed by the server.
  serverWillTranscribe(): Promise<boolean>;
  onServerChoice(listener: () => void): () => void;
}

// TODO: the real rules (C6) replace this stand-in; until then the head start never runs.
export function createHeadStartRules(deps: HeadStartRulesDeps): HeadStartRules {
  void deps;
  return {
    start: () => () => undefined,
    refresh: async () => undefined,
    mayRun: () => false,
  };
}
