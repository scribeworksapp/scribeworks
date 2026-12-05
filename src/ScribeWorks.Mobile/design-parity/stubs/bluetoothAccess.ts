// The harness has no Bluetooth permission flow (react-native-web has no PermissionsAndroid): access is always granted,
// so the Plaud screens render their scanning and idle states from the scenarios.
export const BLUETOOTH_DENIED_MESSAGE =
  'ScribeWorks needs Bluetooth to find your Plaud. Allow Bluetooth for ScribeWorks in your phone settings, then try again.';
export type BluetoothAccess = { granted: true } | { granted: false; message: string };

export async function checkBluetoothAccess(): Promise<BluetoothAccess> {
  return { granted: true };
}

export async function requestBluetoothAccess(): Promise<BluetoothAccess> {
  return { granted: true };
}

export function onBluetoothGranted(_listener: () => void): () => void {
  return () => {};
}
