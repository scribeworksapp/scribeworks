import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import type { TranscribeOn } from '../core/recordings/types';
import type { ServerTranscriptionSettingsStore } from '../core/transcription/ServerTranscriptionSettings';
import type { TranscriptionOptionsStore } from '../core/transcription/TranscriptionOptionsStore';

export interface TranscribeOnStampDeps {
  settings: ServerTranscriptionSettingsStore;
  options: TranscriptionOptionsStore;
}

// Neither store ever rejects, but adding a recording must not fail because of them, so a rejection counts as "not loaded".
async function loaded(deps: TranscribeOnStampDeps): Promise<void> {
  try {
    await Promise.all([deps.settings.ready, deps.options.ready()]);
  } catch {
    // Read what each store holds now.
  }
}

// The model the row asks for: the person's pick while the server still offers it, else the server's default, else the
// first one. A cloud model the person hasn't agreed to is never asked for: the setting stays on the phone when another
// account signs in, but an agreement is the account's own. Null when the person has it off, the server never answered
// this sign-in, or nothing can be used: the phone then transcribes.
function stampFor(deps: TranscribeOnStampDeps): TranscribeOn | null {
  const { on, model } = deps.settings.get();
  const options = deps.options.get();
  if (!on || !options?.shown) return null;
  const usable = options.models.filter((m) => !m.needsConsent);
  const chosen =
    usable.find((m) => m.ref === model) ??
    usable.find((m) => m.ref === options.defaultRef) ??
    usable[0];
  return chosen ? { where: 'server', model: chosen.ref, modelLabel: chosen.name } : null;
}

// Wraps repo.add so a recording added while the person has server transcription on carries transcribeOn.
export function withTranscribeOnStamp(
  repo: RecordingsRepo,
  deps: TranscribeOnStampDeps,
): RecordingsRepo {
  return {
    ...repo,
    async add(input) {
      if (input.transcribeOn) return repo.add(input);
      await loaded(deps);
      const transcribeOn = stampFor(deps);
      return repo.add(transcribeOn ? { ...input, transcribeOn } : input);
    },
  };
}
