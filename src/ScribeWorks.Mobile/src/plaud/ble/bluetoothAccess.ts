import { PermissionsAndroid, Platform } from 'react-native';
import { getBleManager } from './bleManager';

export type BluetoothAccess = { granted: true } | { granted: false; message: string };

export const BLUETOOTH_DENIED_MESSAGE =
  'ScribeWorks needs Bluetooth to find your voice recorder. Allow Bluetooth for ScribeWorks in your phone settings, then try again.';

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

const IOS_SETTLED_STATES = ['PoweredOn', 'PoweredOff', 'Unsupported', 'Unauthorized'];
const IOS_CHECK_WAIT_MS = 2_000;
const IOS_PROMPT_WAIT_MS = 60_000;

// iOS has no permission call: the system asks when the manager is first built, and until the person answers the state
// is Unknown. Only a settled state other than Unauthorized counts as allowed; an unanswered question is not allowed.
async function iosAccess(waitMs: number): Promise<BluetoothAccess> {
  const manager = getBleManager();
  let subscription: { remove(): void } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const settled = await new Promise<string>((resolve) => {
    timer = setTimeout(() => resolve('Unknown'), waitMs);
    subscription = manager.onStateChange((state) => {
      if (IOS_SETTLED_STATES.includes(state)) resolve(state);
    }, true);
  });
  clearTimeout(timer);
  subscription?.remove();
  return settled === 'PoweredOn' || settled === 'PoweredOff' ? { granted: true } : denied;
}

// Whether the app may scan and connect now. Android never prompts here. On iOS the system prompt comes when the manager is
// first built, so call this only once a recorder is paired.
export async function checkBluetoothAccess(): Promise<BluetoothAccess> {
  if (Platform.OS === 'ios') return iosAccess(IOS_CHECK_WAIT_MS);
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
  if (Platform.OS === 'ios') {
    access = await iosAccess(IOS_PROMPT_WAIT_MS);
  } else if (
    Platform.OS === 'android' &&
    Number(Platform.Version) >= ANDROID_RUNTIME_BLUETOOTH_API
  ) {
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
