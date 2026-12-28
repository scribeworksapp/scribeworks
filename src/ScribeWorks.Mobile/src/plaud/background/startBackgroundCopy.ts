import { AppRegistry, Platform } from 'react-native';
import { getAppServices } from '../../services/appServices';
import type { DeviceSourcesRegistry } from '../../core/sources/DeviceSource';
import { getBleManager, onRestore } from '../ble/bleManager';
import { recordersAvailable } from '../recordersAvailable';
import { createAndroidBackgroundHost } from './androidBackgroundHost';
import { BACKGROUND_COPY_TASK } from './BackgroundCopyHost';
import { createBackgroundCopyTask } from './backgroundCopyTask';
import { followBackgroundCopySwitches } from './backgroundRegistration';
import { createIosBackgroundHost } from './iosBackgroundScan';

// Called once from index.ts, before the router loads. The Android foreground service starts this task, also when the
// app was swiped away. It uses the runtime's one services instance, so it shares the app's engine turn, pipeline and
// head start runner, and registers nothing.
export function registerBackgroundCopyTask(): void {
  if (Platform.OS !== 'android') return;
  AppRegistry.registerHeadlessTask(BACKGROUND_COPY_TASK, () => async () => {
    const { deviceSources } = getAppServices();
    await createBackgroundCopyTask({
      registry: deviceSources,
      host: createAndroidBackgroundHost(),
    })();
  });
}

// Called by a root component with the app's own registry: keeps the OS scan in step with the per-device switches and,
// on iOS, copies when the OS relaunches the app for a known device. Returns the function that detaches it.
export function attachBackgroundCopy(registry: DeviceSourcesRegistry): () => void {
  if (!recordersAvailable()) return () => {};
  if (Platform.OS === 'android') {
    return followBackgroundCopySwitches(registry, createAndroidBackgroundHost());
  }
  if (Platform.OS !== 'ios') return () => {};
  const copy = () => void task().catch(() => {});
  const host = createIosBackgroundHost(getBleManager(), copy);
  const task = createBackgroundCopyTask({ registry, host });
  const stopFollowing = followBackgroundCopySwitches(registry, host);
  // If iOS did not wake the app, the copy finishes on the next open (the scan restarts and finds the device).
  const stopRestore = onRestore(copy);
  return () => {
    stopFollowing();
    stopRestore();
    void host.unregisterScan();
  };
}
