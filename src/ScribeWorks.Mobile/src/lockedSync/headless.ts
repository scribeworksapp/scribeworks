import type { Services } from '../services/Services';
import { startLockedSync, type HostEnv } from './host';

// Runs while Android holds a window open for the headless task. Resolves only once the window has closed and its cleanup
// (pipeline stop, card end, schedule) has finished: resolving earlier lets Android end the task under the cleanup.
export async function runLockedSyncTask(services: Services, env?: HostEnv): Promise<void> {
  const resolved = env ?? (await import('./rnEnv')).rnHostEnv;
  await startLockedSync(services, resolved).windowSettled();
}
