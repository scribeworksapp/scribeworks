import { File, Paths } from 'expo-file-system';
import { emptySetupState } from '../core/setup/setupStore';
import type { SetupState } from '../core/setup/types';
import type { SetupStatePort } from './storedSetupStore';

// Reads what a saved file holds; anything missing or of the wrong kind falls back to the empty state's value.
export function parseSetupState(value: unknown): SetupState | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Partial<SetupState>;
  const steps: SetupState['steps'] = {};
  if (v.steps && typeof v.steps === 'object') {
    for (const [id, outcome] of Object.entries(v.steps)) {
      if (outcome === 'done' || outcome === 'skipped') steps[id as keyof typeof steps] = outcome;
    }
  }
  return {
    seen: typeof v.seen === 'boolean' ? v.seen : emptySetupState.seen,
    steps,
    stoppedAt: typeof v.stoppedAt === 'string' ? v.stoppedAt : null,
    cardDismissed: v.cardDismissed === true,
    testRecordingId: typeof v.testRecordingId === 'string' ? v.testRecordingId : null,
  };
}

export function createFileSetupStatePort(): SetupStatePort {
  const file = () => new File(`${Paths.document.uri.replace(/\/$/, '')}/setup-state.json`);
  return {
    async load() {
      const f = file();
      if (!f.exists) return null;
      try {
        return parseSetupState(JSON.parse(await f.text()));
      } catch {
        return null;
      }
    },
    async save(state) {
      const f = file();
      if (!f.exists) f.create({ intermediates: true });
      await f.write(JSON.stringify(state));
    },
  };
}
