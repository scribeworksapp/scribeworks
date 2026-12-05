import type { DeviceSource, DeviceSourcesRegistry } from '../../core/sources/DeviceSource';
import type { BackgroundCopyHost } from './BackgroundCopyHost';

const DEFAULT_TIMEOUT_MS = 30 * 60 * 1000;

// One copy at a time in this JS runtime, however many tasks the OS starts (each Android headless start builds its own).
let running = false;

export interface BackgroundCopyTaskDeps {
  registry: DeviceSourcesRegistry;
  host: BackgroundCopyHost;
  // Ends a copy that hangs, so the foreground service cannot run for ever.
  timeoutMs?: number;
}

// Devices that can copy without the person: background copy on, a protocol we speak, and keys already fetched.
function eligible(source: DeviceSource): boolean {
  return source.settings().backgroundCopy && source.supported && source.unlocked;
}

// The headless task: copies new recordings from every device with background copy on, then stops the service, also
// when a copy throws. One device failing does not stop the others; the first error is rethrown after the service stops.
// A second run while one is going, from any task, returns at once: the first one stops the service.
export function createBackgroundCopyTask(deps: BackgroundCopyTaskDeps): () => Promise<void> {
  const { registry, host, timeoutMs = DEFAULT_TIMEOUT_MS } = deps;
  return async () => {
    if (running) return;
    running = true;
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), timeoutMs);
    let failure: { error: unknown } | undefined;
    try {
      for (const source of registry.list().filter(eligible)) {
        try {
          host.showProgress(`Copying from ${source.name}…`, 0, 0);
          await source.syncNew(abort.signal, (p) =>
            host.showProgress(`Copying from ${source.name}…`, p.bytesDone, p.bytesTotal),
          );
        } catch (error) {
          failure ??= { error };
        }
      }
    } finally {
      clearTimeout(timer);
      running = false;
      host.stopService();
    }
    if (failure) throw failure.error;
  };
}
