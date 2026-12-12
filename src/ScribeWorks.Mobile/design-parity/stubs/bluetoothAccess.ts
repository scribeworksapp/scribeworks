import { harness } from '../harnessState';

// A stability sweep (?live=bluetooth-off, bluetooth-refused) can turn Bluetooth off to reach the card that asks for it.
const off = () => harness.live === 'bluetooth-off' || harness.live === 'bluetooth-refused';

// The harness has no Bluetooth permission flow (react-native-web has no PermissionsAndroid): access is always granted,
// so the Plaud screens render their scanning and idle states from the scenarios.
export const BLUETOOTH_DENIED_MESSAGE =
  'ScribeWorks needs Bluetooth to find your voice recorder. Allow Bluetooth for ScribeWorks in your phone settings, then try again.';
export type BluetoothAccess = { granted: true } | { granted: false; message: string };

export async function checkBluetoothAccess(): Promise<BluetoothAccess> {
  return off() ? { granted: false, message: BLUETOOTH_DENIED_MESSAGE } : { granted: true };
}

export async function requestBluetoothAccess(): Promise<BluetoothAccess> {
  return off() ? { granted: false, message: BLUETOOTH_DENIED_MESSAGE } : { granted: true };
}

export function onBluetoothGranted(): () => void {
  return () => {};
}
