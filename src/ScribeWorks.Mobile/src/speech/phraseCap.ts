const DEFAULT_CAP_MS = 15_000;

const CAP_MS: Record<string, number> = { 'gigaspeech2-thai': 28_000 };

// The longest phrase, in ms, that a speech model is given in one decode.
export function phraseCapMs(modelId: string): number {
  return CAP_MS[modelId] ?? DEFAULT_CAP_MS;
}
