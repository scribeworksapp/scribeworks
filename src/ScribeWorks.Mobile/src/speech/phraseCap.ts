const DEFAULT_CAP_MS = 15_000;

// TODO: 28_000 for gigaspeech2-thai once its cap is tested on the phone.
const CAP_MS: Record<string, number> = {};

// The longest phrase, in ms, that a speech model is given in one decode.
export function phraseCapMs(modelId: string): number {
  return CAP_MS[modelId] ?? DEFAULT_CAP_MS;
}
