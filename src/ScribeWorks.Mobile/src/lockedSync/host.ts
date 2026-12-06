import type { Services } from '../services/Services';

// TODO: the real host opens a background window, gates the pipeline while it is open, and is idempotent per runtime.
export function startLockedSync(services: Services): void {
  void services;
}
