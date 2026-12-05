import { BleManager } from 'react-native-ble-plx';
import { BLE_RESTORE_IDENTIFIER, getBleManager, onRestore } from './bleManager';

describe('bleManager', () => {
  it('one instance with restore identifier', () => {
    const first = getBleManager();
    const second = getBleManager();

    expect(second).toBe(first);
    expect(BleManager).toHaveBeenCalledTimes(1);
    expect(BLE_RESTORE_IDENTIFIER).toBe('scribeworks-ble');
    expect(jest.mocked(BleManager).mock.calls[0][0]).toMatchObject({
      restoreStateIdentifier: 'scribeworks-ble',
    });
  });

  it('onRestore: listeners get the restored state, also when they subscribe late', () => {
    getBleManager();
    const options = jest.mocked(BleManager).mock.calls[0][0] as unknown as {
      restoreStateFunction: (state: unknown) => void;
    };
    const early = jest.fn();
    const stop = onRestore(early);
    const state = { connectedPeripherals: [] };

    options.restoreStateFunction(state);
    const late = jest.fn();
    onRestore(late);
    stop();
    options.restoreStateFunction(null);

    expect(early).toHaveBeenCalledTimes(1);
    expect(early).toHaveBeenCalledWith(state);
    expect(late).toHaveBeenNthCalledWith(1, state);
  });
});
