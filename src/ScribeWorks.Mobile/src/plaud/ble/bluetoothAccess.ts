import { PermissionsAndroid, Platform } from 'react-native';
import { getBleManager } from './bleManager';

export type BluetoothAccess = { granted: true } | { granted: false; message: string };

export const BLUETOOTH_DENIED_MESSAGE =
  'ScribeWorks needs Bluetooth to find your Plaud. Allow Bluetooth for ScribeWorks in your phone settings, then try again.';

const ANDROID_RUNTIME_BLUETOOTH_API = 31;
const ANDROID_PERMISSIONS = [
  PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
  PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
];

const grantedListeners = new Set<() => void>();

// Fires after a request is granted, so something waiting to scan can start.
export function onBluetoothGranted(listener: () => void): () => void {
  grantedListeners.add(listener);
  return () => void grantedListeners.delete(listener);
}

const denied: BluetoothAccess = { granted: false, message: BLUETOOTH_DENIED_MESSAGE };

// iOS has no permission call: the system asks on the first Bluetooth use, and the manager reports Unauthorized after a no.
async function iosAccess(): Promise<BluetoothAccess> {
  return (await getBleManager().state()) === 'Unauthorized' ? denied : { granted: true };
}

// Whether the app may scan and connect now. Never shows a prompt.
export async function checkBluetoothAccess(): Promise<BluetoothAccess> {
  if (Platform.OS === 'ios') return iosAccess();
  if (Platform.OS !== 'android' || Number(Platform.Version) < ANDROID_RUNTIME_BLUETOOTH_API) {
    return { granted: true };
  }
  const results = await Promise.all(ANDROID_PERMISSIONS.map((p) => PermissionsAndroid.check(p)));
  return results.every(Boolean) ? { granted: true } : denied;
}

// Asks for Bluetooth where the platform has a prompt (Android 12+: scan and connect). Call it from the screen that needs
// the scan, never at launch.
export async function requestBluetoothAccess(): Promise<BluetoothAccess> {
  let access: BluetoothAccess;
  if (Platform.OS === 'android' && Number(Platform.Version) >= ANDROID_RUNTIME_BLUETOOTH_API) {
    const results = await PermissionsAndroid.requestMultiple(ANDROID_PERMISSIONS);
    access = ANDROID_PERMISSIONS.every((p) => results[p] === PermissionsAndroid.RESULTS.GRANTED)
      ? { granted: true }
      : denied;
  } else {
    access = await checkBluetoothAccess();
  }
  if (access.granted) grantedListeners.forEach((listener) => listener());
  return access;
}
