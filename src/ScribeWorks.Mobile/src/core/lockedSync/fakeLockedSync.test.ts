import { describe, expect, it } from 'vitest';
import type { CardPayload, LockedSyncEvents } from '../../../modules/lock-card';
import { createFakeLockedSync } from './fakeLockedSync';

const card: CardPayload = {
  title: 'ScribeWorks',
  text: 'Transcribing 42% · 1 of 2',
  progress: 0.42,
  ongoing: true,
  action: null,
};

describe('fakeLockedSync', () => {
  it('fakeLockedSync_RecordsCallsAndEmits: records every function and emits every event', async () => {
    const fake = createFakeLockedSync();
    const seen: string[] = [];
    fake.addListener('window', (e) => seen.push(`window:${e.state}:${e.kind}`));
    fake.addListener('action', (e) => seen.push(`action:${e.id}`));
    fake.addListener('thermal', (e) => seen.push(`thermal:${e.hot}`));

    expect(await fake.begin(card)).toBe(true);
    fake.arm(card);
    fake.arm(null);
    fake.update(card);
    fake.schedule('wifi', 1000);
    fake.writeWidget({ toSync: 2, lastSyncAt: null });
    expect(await fake.cardAllowed()).toBe(true);
    fake.openCardSettings();
    expect(fake.isHot()).toBe(false);
    expect(fake.continuedSupported()).toBe(true);
    fake.emit('action', { id: 'use_mobile_data' });
    fake.emit('action', { id: 'try_again' });
    fake.emit('thermal', { hot: true });
    fake.end(null, 0);

    expect(fake.calls.map((c) => c.method)).toEqual([
      'begin',
      'arm',
      'arm',
      'update',
      'schedule',
      'writeWidget',
      'cardAllowed',
      'openCardSettings',
      'isHot',
      'continuedSupported',
      'end',
    ]);
    expect(seen).toEqual([
      'window:open:service',
      'action:use_mobile_data',
      'action:try_again',
      'thermal:true',
      'window:closed:service',
    ]);
  });

  it('end emits closed only if a window was open', () => {
    const fake = createFakeLockedSync();
    const events: LockedSyncEvents['window'][] = [];
    fake.addListener('window', (e) => events.push(e));

    fake.end(null, 0);

    expect(events).toEqual([]);
  });

  it('a refused begin resolves false and opens nothing', async () => {
    const fake = createFakeLockedSync();
    fake.setBeginResult(false);
    const events: unknown[] = [];
    fake.addListener('window', (e) => events.push(e));

    expect(await fake.begin(card)).toBe(false);
    expect(events).toEqual([]);
    expect(fake.windowOpen).toBe(false);
  });

  it('a removed listener hears nothing more', () => {
    const fake = createFakeLockedSync();
    const heard: boolean[] = [];
    const sub = fake.addListener('thermal', (e) => heard.push(e.hot));

    fake.emit('thermal', { hot: true });
    sub.remove();
    fake.emit('thermal', { hot: false });

    expect(heard).toEqual([true]);
  });

  it('device state follows the setters', async () => {
    const fake = createFakeLockedSync();
    fake.setCardAllowed(false);
    fake.setHot(true);
    fake.setContinuedSupported(false);

    expect(await fake.cardAllowed()).toBe(false);
    expect(fake.isHot()).toBe(true);
    expect(fake.continuedSupported()).toBe(false);
  });
});
