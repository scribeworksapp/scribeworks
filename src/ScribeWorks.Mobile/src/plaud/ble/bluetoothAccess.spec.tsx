import { PermissionsAndroid, Platform } from 'react-native';
import {
  BLUETOOTH_DENIED_MESSAGE,
  checkBluetoothAccess,
  onBluetoothGranted,
  requestBluetoothAccess,
} from './bluetoothAccess';

jest.mock('./bleManager', () => ({ getBleManager: jest.fn() }));

const { BLUETOOTH_SCAN, BLUETOOTH_CONNECT } = PermissionsAndroid.PERMISSIONS;

describe('bluetooth access on Android 12+', () => {
  beforeEach(() => {
    Platform.OS = 'android';
    Object.defineProperty(Platform, 'Version', { value: 34, configurable: true });
  });
  afterEach(() => jest.restoreAllMocks());

  it('asks for scan and connect, and tells listeners when granted', async () => {
    const request = jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue({
      [BLUETOOTH_SCAN]: 'granted',
      [BLUETOOTH_CONNECT]: 'granted',
    } as never);
    const heard = jest.fn();
    const off = onBluetoothGranted(heard);

    expect(await requestBluetoothAccess()).toEqual({ granted: true });

    expect(request).toHaveBeenCalledWith([BLUETOOTH_SCAN, BLUETOOTH_CONNECT]);
    expect(heard).toHaveBeenCalledTimes(1);
    off();
  });

  it('is denied when either permission is refused', async () => {
    jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue({
      [BLUETOOTH_SCAN]: 'granted',
      [BLUETOOTH_CONNECT]: 'never_ask_again',
    } as never);
    const heard = jest.fn();
    const off = onBluetoothGranted(heard);

    expect(await requestBluetoothAccess()).toEqual({
      granted: false,
      message: BLUETOOTH_DENIED_MESSAGE,
    });
    expect(heard).not.toHaveBeenCalled();
    off();
  });

  it('check does not prompt', async () => {
    jest
      .spyOn(PermissionsAndroid, 'check')
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    const request = jest.spyOn(PermissionsAndroid, 'requestMultiple');

    expect((await checkBluetoothAccess()).granted).toBe(false);
    expect(request).not.toHaveBeenCalled();
  });
});
