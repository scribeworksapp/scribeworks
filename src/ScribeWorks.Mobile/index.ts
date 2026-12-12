import './proof/engineProof';
// The Android background-copy foreground service starts this headless task; it must be registered before the router.
import { registerLockedSyncTask } from './src/lockedSync/registerLockedSyncTask';
import { registerBackgroundCopyTask } from './src/plaud/background/startBackgroundCopy';

registerBackgroundCopyTask();
// The locked-sync service and its WorkManager worker start this headless task (Android).
registerLockedSyncTask();

// The router loads every route under app/.
import 'expo-router/entry';
