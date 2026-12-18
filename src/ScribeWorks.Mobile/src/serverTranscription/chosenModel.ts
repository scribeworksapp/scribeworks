import type {
  SpeechModelOption,
  TranscriptionOptions,
} from '../core/transcription/TranscriptionApi';

// The model a recording made now would ask for: the person's pick while the server still offers it, else the server's
// default, else the first one. A cloud model the person hasn't agreed to is never asked for: the setting stays on the
// phone when another account signs in, but an agreement is the account's own. Null when nothing can be used.
export function chosenModel(
  options: TranscriptionOptions | null,
  picked: string | null,
): SpeechModelOption | null {
  if (!options?.shown) return null;
  const usable = options.models.filter((m) => !m.needsConsent);
  return (
    usable.find((m) => m.ref === picked) ??
    usable.find((m) => m.ref === options.defaultRef) ??
    usable[0] ??
    null
  );
}
