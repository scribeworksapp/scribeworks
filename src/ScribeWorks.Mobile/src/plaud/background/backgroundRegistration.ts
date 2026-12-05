import type { DeviceSourcesRegistry } from '../../core/sources/DeviceSource';
import type { BackgroundCopyHost } from './BackgroundCopyHost';

// Keeps the platform scan in step with the devices that have background copy on: the scan is registered for their
// serials (a DeviceSource's id is its serial) and removed when none is left. The registry fires when a source is added,
// forgotten or changes settings. Returns the function that stops following it.
export function followBackgroundCopySwitches(
  registry: DeviceSourcesRegistry,
  host: BackgroundCopyHost,
): () => void {
  let applied: string | undefined;
  let chain: Promise<void> = Promise.resolve();
  const apply = () => {
    const serials = registry
      .list()
      .filter((s) => s.kind === 'plaud' && s.settings().backgroundCopy)
      .map((s) => s.id)
      .sort();
    const key = serials.join(',');
    if (key === applied) return;
    applied = key;
    // Registrations run one after another, so a quick on-off-on cannot land out of order.
    chain = chain
      .then(() => (serials.length > 0 ? host.registerScan(serials) : host.unregisterScan()))
      .catch(() => {
        // Registering failed (Bluetooth off, permission missing): try again at the next change or app start.
        if (applied === key) applied = undefined;
      });
  };
  apply();
  return registry.subscribe(apply);
}
