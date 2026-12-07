import { lockedSyncNative } from '../../modules/lock-card';
import type { FakeLockedSync } from '../core/lockedSync/fakeLockedSync';
import { createNativeThermal } from './nativeThermal';

describe('nativeThermal on the Jest native fake', () => {
  it('nativeThermal_FollowsEvents', () => {
    const native = lockedSyncNative() as FakeLockedSync;
    const thermal = createNativeThermal();
    const listener = jest.fn();
    const off = thermal.subscribe(listener);

    native.setHot(true);
    native.emit('thermal', { hot: true });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(thermal.hot).toBe(true);

    off();
    native.setHot(false);
    native.emit('thermal', { hot: false });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(thermal.hot).toBe(false);
  });
});
