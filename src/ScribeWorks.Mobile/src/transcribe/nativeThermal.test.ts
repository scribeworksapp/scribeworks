import { describe, expect, it, vi } from 'vitest';
import { createFakeLockedSync } from '../core/lockedSync/fakeLockedSync';

const native = createFakeLockedSync();
vi.mock('../../modules/lock-card', () => ({ lockedSyncNative: () => native }));

const { createNativeThermal } = await import('./nativeThermal');

describe('nativeThermal', () => {
  it('nativeThermal_FollowsEvents', () => {
    const thermal = createNativeThermal();
    const seen: boolean[] = [];
    const off = thermal.subscribe(() => seen.push(thermal.hot));
    expect(thermal.hot).toBe(false);

    native.setHot(true);
    native.emit('thermal', { hot: true });
    expect(seen).toEqual([true]);
    expect(thermal.hot).toBe(true);

    native.setHot(false);
    native.emit('thermal', { hot: false });
    expect(seen).toEqual([true, false]);

    off();
    native.emit('thermal', { hot: true });
    expect(seen).toEqual([true, false]);
  });
});
