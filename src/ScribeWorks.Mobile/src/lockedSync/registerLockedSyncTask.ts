import { AppRegistry, Platform } from 'react-native';
import { getAppServices } from '../services/appServices';
import { runLockedSyncTask } from './headless';

export const LOCKED_SYNC_TASK = 'ScribeWorksLockedSync';

// Called once from index.ts, before the router loads. The Android sync service and its WorkManager worker start this
// headless task, also when the app was swiped away. It uses the runtime's one services instance.
export function registerLockedSyncTask(): void {
  if (Platform.OS !== 'android') return;
  AppRegistry.registerHeadlessTask(
    LOCKED_SYNC_TASK,
    () => () => runLockedSyncTask(getAppServices()),
  );
}
