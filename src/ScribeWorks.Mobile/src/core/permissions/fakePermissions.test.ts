import { describe, expect, it } from 'vitest';
import { createFakePermissions } from './fakePermissions';

describe('fakePermissions', () => {
  it('defaults to everything allowed and background unsupported', async () => {
    const p = createFakePermissions();
    expect(await p.state('microphone')).toBe('allowed');
    expect(await p.state('notifications')).toBe('allowed');
    expect(await p.state('background')).toBe('unsupported');
  });

  it('a request allows an askable permission, or leaves it denied when refused', async () => {
    const p = createFakePermissions({ microphone: 'ask', notifications: 'ask' }, ['notifications']);
    expect(await p.request('microphone')).toBe('allowed');
    expect(await p.request('notifications')).toBe('denied');
    await p.openSettings('notifications');
    expect(p.opened).toEqual(['notifications']);
  });
});
