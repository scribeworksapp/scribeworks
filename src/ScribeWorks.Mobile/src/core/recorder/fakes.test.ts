import { describe, expect, it } from 'vitest';
import type { PendingStop, RecorderStatus } from '../../../modules/lock-card';
import { createFakeCardPermission } from './fakeCardPermission';
import { createFakeLockCard } from './fakeLockCard';
import { createFakeMicSource } from './fakeMicSource';

describe('fakeLockCard', () => {
  it('start gives a recording with an id, and a second start rejects', async () => {
    const card = createFakeLockCard();
    const status = await card.start();

    expect(status.phase).toBe('recording');
    expect(status.id).toEqual(expect.any(String));
    await expect(card.start()).rejects.toThrow();
  });

  it('pause and resume change the phase and the level', async () => {
    const card = createFakeLockCard();
    await card.start();
    card.setMeteringDb(-20);
    await card.pause();
    expect(card.getStatus()).toMatchObject({ phase: 'paused', meteringDb: null });
    await card.resume();
    expect(card.getStatus()).toMatchObject({ phase: 'recording', meteringDb: -20 });
  });

  it('bookmark counts, and the 1001st is ignored', async () => {
    const card = createFakeLockCard();
    await card.start();
    for (let i = 0; i < 1001; i++) await card.bookmark();

    expect(card.getStatus().bookmarkCount).toBe(1000);
    const stop = await card.stop();
    expect(stop.bookmarksMs).toHaveLength(1000);
  });

  it('stop resolves a PendingStop, then fires onStopped and onStatus idle', async () => {
    const card = createFakeLockCard({ now: () => 5000 });
    const events: string[] = [];
    card.addListener('onStopped', (stop: PendingStop) => events.push(`stopped ${stop.id}`));
    card.addListener('onStatus', (s: RecorderStatus) => events.push(`status ${s.phase}`));
    const { id } = await card.start();
    card.advance(1500);
    await card.bookmark();
    const stop = await card.stop();

    expect(stop).toMatchObject({ id, durationMs: 1500, startedAtMs: 5000, bookmarksMs: [1500] });
    expect(events).toEqual([
      'status recording',
      'status recording',
      `stopped ${id}`,
      'status idle',
    ]);
    expect(card.getStatus().phase).toBe('idle');
  });

  it('discard writes no pending stop and fires idle', async () => {
    const card = createFakeLockCard();
    const phases: string[] = [];
    card.addListener('onStatus', (s: RecorderStatus) => phases.push(s.phase));
    await card.start();
    await card.discard();

    expect(await card.pendingStops()).toEqual([]);
    expect(phases.at(-1)).toBe('idle');
  });

  it('pendingStops holds a stop until ackStop; an unknown ackStop is ignored', async () => {
    const card = createFakeLockCard();
    await card.start();
    const stop = await card.stop();

    expect(await card.pendingStops()).toEqual([stop]);
    await card.ackStop('unknown');
    expect(await card.pendingStops()).toEqual([stop]);
    await card.ackStop(stop.id);
    expect(await card.pendingStops()).toEqual([]);
  });

  it('emitStoppedFromCard behaves like a card Stop', async () => {
    const card = createFakeLockCard();
    const stopped: PendingStop[] = [];
    card.addListener('onStopped', (s: PendingStop) => stopped.push(s));
    await card.start();
    const stop = card.emitStoppedFromCard();

    expect(stopped).toEqual([stop]);
    expect(await card.pendingStops()).toEqual([stop]);
    expect(card.getStatus().phase).toBe('idle');
  });

  it('fakeLockCard_LockScreenStart_StopCarriesLockScreen', async () => {
    const card = createFakeLockCard();
    await card.startFromLockScreen();

    expect(card.getStatus().phase).toBe('recording');
    expect((await card.stop()).startedFrom).toBe('lockScreen');
  });

  it('fakeLockCard_AppStart_StopCarriesApp', async () => {
    const card = createFakeLockCard();
    await card.startFromLockScreen();
    await card.stop();
    await card.start();

    expect((await card.stop()).startedFrom).toBe('app');
  });

  it('fakeLockCard_LockStartStatus_DefaultsAndSet', async () => {
    const card = createFakeLockCard();
    expect(await card.lockStartStatus()).toEqual({
      enabled: false,
      supported: true,
      tileAdded: false,
      recordEntry: false,
    });

    await card.setLockStartEnabled(true);
    expect((await card.lockStartStatus()).enabled).toBe(true);
    expect(await card.requestAddTile()).toBe('added');
    expect((await card.lockStartStatus()).tileAdded).toBe(true);

    card.setLockStart({ enabled: false, supported: false, tileAdded: null, recordEntry: null });
    expect(await card.lockStartStatus()).toEqual({
      enabled: false,
      supported: false,
      tileAdded: null,
      recordEntry: null,
    });
  });

  it('fakeLockCard_SetRecordEntryEnabled_ShowsInLockStartStatus', async () => {
    const card = createFakeLockCard();

    await card.setRecordEntryEnabled(true);
    expect((await card.lockStartStatus()).recordEntry).toBe(true);
    await card.setRecordEntryEnabled(false);
    expect((await card.lockStartStatus()).recordEntry).toBe(false);
  });

  it('failNext makes the next call reject, once', async () => {
    const card = createFakeLockCard();
    card.failNext('start', new Error('mic busy'));

    await expect(card.start()).rejects.toThrow('mic busy');
    await expect(card.start()).resolves.toMatchObject({ phase: 'recording' });
  });

  it('a removed listener hears nothing more', async () => {
    const card = createFakeLockCard();
    const phases: string[] = [];
    const sub = card.addListener('onStatus', (s: RecorderStatus) => phases.push(s.phase));
    sub.remove();
    await card.start();

    expect(phases).toEqual([]);
  });
});

describe('fakeMicSource', () => {
  const status: RecorderStatus = {
    phase: 'recording',
    id: 'a',
    elapsedMs: 10,
    meteringDb: -30,
    bookmarkCount: 1,
  };

  it('setStatus notifies subscribers and status() returns it', () => {
    const mic = createFakeMicSource();
    const heard: RecorderStatus[] = [];
    const unsubscribe = mic.subscribe((s) => heard.push(s));
    mic.setStatus(status);
    unsubscribe();
    mic.setStatus({ ...status, phase: 'idle' });

    expect(heard).toEqual([status]);
    expect(mic.status().phase).toBe('idle');
  });

  it('failNext rejects the next call once, and calls and titles are recorded', async () => {
    const mic = createFakeMicSource();
    mic.failNext('start', new Error('denied'));
    await expect(mic.start()).rejects.toThrow('denied');
    await mic.start();
    mic.setTitle('Standup');
    await mic.stop();

    expect(mic.calls).toEqual(['start', 'start', 'setTitle', 'stop']);
    expect(mic.titles).toEqual(['Standup']);
  });
});

describe('fakeCardPermission', () => {
  it('setEnabled changes enabled(), and the calls are counted', async () => {
    const permission = createFakeCardPermission();
    expect(await permission.enabled()).toBe(true);
    permission.setEnabled(false);
    expect(await permission.enabled()).toBe(false);
    expect(await permission.askOnce()).toBe(false);
    await permission.openSettings();
    await permission.openSettings();

    expect(permission.askOnceCalls).toBe(1);
    expect(permission.openSettingsCalls).toBe(2);
  });
});
