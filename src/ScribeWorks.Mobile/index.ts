// The Android background-copy foreground service starts this headless task; it must be registered before the router.
import { registerBackgroundCopyTask } from './src/plaud/background/startBackgroundCopy';

registerBackgroundCopyTask();

// The router loads every route under app/.
import 'expo-router/entry';
