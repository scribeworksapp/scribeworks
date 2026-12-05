import { harness, useHarnessVersion } from '../harnessState';

export function useShareIntent() {
  useHarnessVersion();
  return { shareIntent: { ...harness.shared }, resetShareIntent: () => undefined };
}
