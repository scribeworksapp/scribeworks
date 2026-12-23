import { describe, expect, it } from 'vitest';

import type { LiveAudio, LiveAudioEnded } from '../../../modules/lock-card';
import { createFakeLockCard } from './fakeLockCard';

const T0 = 1_700_000_000_000;

async function recording(enabled = true) {
  const lockCard = createFakeLockCard({ now: () => T0 });
  await lockCard.setLiveCopyEnabled(enabled);
  const ready: LiveAudio[] = [];
  const ended: LiveAudioEnded[] = [];
  lockCard.addListener('onLiveAudio', (audio) => ready.push(audio));
  lockCard.addListener('onLiveAudioEnded', (event) => ended.push(event));
  const { id } = await lockCard.start();
  return { lockCard, ready, ended, id: id as string };
}

describe('FakeLockCard live copy', () => {
  it('FakeLockCard_WhenCopyEnabled_SendsReadyEvery30s', async () => {
    const { lockCard, ready, id } = await recording();

    lockCard.advance(29_999);
    expect(ready).toEqual([]);
    expect(lockCard.getLiveAudio()?.readyMs).toBe(0);
    lockCard.advance(1);
    expect(ready.map((audio) => audio.readyMs)).toEqual([30_000]);
    lockCard.advance(270_000);

    expect(ready).toHaveLength(10);
    expect(ready.map((audio) => audio.readyMs)).toEqual(
      Array.from({ length: 10 }, (_, i) => (i + 1) * 30_000),
    );
    expect(ready[0]).toEqual({
      id,
      uri: `file:///documents/live/${id}.wav`,
      dataOffset: 44,
      readyMs: 30_000,
    });
    expect(lockCard.getLiveAudio()?.readyMs).toBe(300_000);
  });

  it('FakeLockCard_WhenCopyNotEnabled_HasNoLiveAudio', async () => {
    const { lockCard, ready } = await recording(false);

    lockCard.advance(120_000);

    expect(ready).toEqual([]);
    expect(lockCard.getLiveAudio()).toBeNull();
    expect(await lockCard.liveCopies()).toEqual([]);
  });

  it('FakeLockCard_WhenPaused_CopyStandsStill', async () => {
    const { lockCard, ready } = await recording();
    lockCard.advance(45_000);

    await lockCard.pause();
    lockCard.advance(600_000);
    await lockCard.resume();
    lockCard.advance(15_000);

    expect(ready.map((audio) => audio.readyMs)).toEqual([30_000, 60_000]);
  });

  it('FakeLockCard_WhenKilled_LeavesTheCopyAndNoPendingStop', async () => {
    const { lockCard, ready, ended, id } = await recording();
    const statuses: string[] = [];
    const stops: string[] = [];
    lockCard.addListener('onStatus', (status) => statuses.push(status.phase));
    lockCard.addListener('onStopped', (stop) => stops.push(stop.id));
    await lockCard.pause();
    await lockCard.resume();
    lockCard.advance(70_000);
    const sent = ready.length;
    expect(statuses).toEqual(['paused', 'recording']);
    expect(sent).toBe(2);
    await lockCard.stop();
    expect(stops).toEqual([id]);
    expect(statuses).toEqual(['paused', 'recording', 'idle']);
    await lockCard.start();
    lockCard.advance(70_000);
    const sentBefore = ready.length;
    expect(sentBefore).toBeGreaterThan(sent);
    const statusesBefore = statuses.length;
    const newId = lockCard.getStatus().id as string;

    lockCard.kill();
    lockCard.advance(60_000);

    expect(lockCard.getStatus().phase).toBe('idle');
    expect(lockCard.getLiveAudio()).toBeNull();
    expect((await lockCard.pendingStops()).map((stop) => stop.id)).toEqual([id]);
    expect((await lockCard.liveCopies()).map((copy) => copy.id)).toEqual([id, newId]);
    expect(ready).toHaveLength(sentBefore);
    expect(statuses).toHaveLength(statusesBefore);
    expect(stops).toEqual([id]);
    expect(ended).toEqual([]);
  });

  it('FakeLockCard_WhenCopyEndsEarly_SendsEndedOnceAndDropsTheCopy', async () => {
    const { lockCard, ended, id } = await recording();
    lockCard.advance(30_000);

    lockCard.endLiveCopy('silent');
    lockCard.endLiveCopy('failed');

    expect(ended).toEqual([{ id, reason: 'silent' }]);
    expect(lockCard.getLiveAudio()).toBeNull();
    expect(lockCard.getStatus().phase).toBe('recording');
    await lockCard.stop();
    expect(await lockCard.liveCopies()).toEqual([]);
  });

  it('FakeLockCard_WhenStopped_KeepsTheCopyUntilRemoved', async () => {
    const { lockCard, id } = await recording();
    lockCard.advance(60_000);

    await lockCard.stop();

    expect(lockCard.getLiveAudio()).toBeNull();
    expect(await lockCard.liveCopies()).toEqual([{ id, durationMs: 60_000 }]);
    await lockCard.removeLiveCopy('unknown');
    await lockCard.removeLiveCopy(id);
    expect(await lockCard.liveCopies()).toEqual([]);
  });

  it('FakeLockCard_WhenRecovered_GivesAWavPendingStopOnce', async () => {
    const { lockCard, id } = await recording();
    lockCard.advance(70_000);
    lockCard.kill();

    await lockCard.recoverLiveCopy(id);
    await lockCard.recoverLiveCopy(id);

    expect(await lockCard.pendingStops()).toEqual([
      {
        id,
        fileUri: `file:///documents/recordings/${id}.wav`,
        durationMs: 70_000,
        startedAtMs: T0,
        utcOffsetMinutes: 0,
        bookmarksMs: [],
        startedFrom: 'app',
      },
    ]);
    expect([...lockCard.movedFiles]).toEqual([`file:///documents/recordings/${id}.wav`]);
    expect(await lockCard.liveCopies()).toEqual([]);
  });

  it('FakeLockCard_WhenRecoveringAnIdWithAnotherPendingStop_DoesNothing', async () => {
    const { lockCard, id } = await recording();
    lockCard.advance(30_000);
    await lockCard.stop();

    await lockCard.recoverLiveCopy(id);
    await lockCard.recoverLiveCopy('unknown');

    expect(await lockCard.pendingStops()).toHaveLength(1);
    expect((await lockCard.pendingStops())[0].fileUri).toMatch(/\.m4a$/);
    expect(lockCard.movedFiles.size).toBe(0);
  });

  it('FakeLockCard_WhenKilledDuringRecover_ASecondRecoverFinishesTheMove', async () => {
    const { lockCard, id } = await recording();
    lockCard.advance(70_000);
    lockCard.kill();
    lockCard.killDuringRecover(id);

    await lockCard.recoverLiveCopy(id);
    expect(await lockCard.pendingStops()).toHaveLength(1);
    expect(lockCard.movedFiles.size).toBe(0);
    expect((await lockCard.liveCopies()).map((copy) => copy.id)).toEqual([id]);

    await lockCard.recoverLiveCopy(id);
    expect(await lockCard.liveCopies()).toEqual([]);
    expect(await lockCard.pendingStops()).toHaveLength(1);
    expect([...lockCard.movedFiles]).toEqual([`file:///documents/recordings/${id}.wav`]);
  });

  it('FakeLockCard_WhenDiscarded_RemovesTheCopy', async () => {
    const { lockCard } = await recording();
    lockCard.advance(60_000);

    await lockCard.discard();

    expect(lockCard.getLiveAudio()).toBeNull();
    expect(await lockCard.liveCopies()).toEqual([]);
    expect(await lockCard.pendingStops()).toEqual([]);
  });

  it('FakeLockCard_WhenCopyRemovedAfterKilledRecover_ARecoverMovesNothing', async () => {
    const { lockCard, id } = await recording();
    lockCard.advance(70_000);
    lockCard.kill();
    lockCard.killDuringRecover(id);
    await lockCard.recoverLiveCopy(id);

    await lockCard.removeLiveCopy(id);
    await lockCard.recoverLiveCopy(id);

    expect(lockCard.movedFiles.size).toBe(0);
  });

  it('FakeLockCard_WhenAListenerEndsTheCopyDuringAdvance_StopsAfterThatEvent', async () => {
    const { lockCard, ready } = await recording();
    lockCard.addListener('onLiveAudio', (audio) => {
      if (audio.readyMs === 60_000) lockCard.endLiveCopy('failed');
    });

    lockCard.advance(300_000);

    expect(ready.map((audio) => audio.readyMs)).toEqual([30_000, 60_000]);
    expect(lockCard.getLiveAudio()).toBeNull();
  });

  it('FakeLockCard_WhenKilled_DropsEveryListener', async () => {
    const { lockCard } = await recording();
    const oldEvents: string[] = [];
    lockCard.addListener('onStatus', () => oldEvents.push('onStatus'));
    lockCard.addListener('onStopped', () => oldEvents.push('onStopped'));
    lockCard.addListener('onLiveAudio', () => oldEvents.push('onLiveAudio'));
    lockCard.addListener('onLiveAudioEnded', () => oldEvents.push('onLiveAudioEnded'));
    lockCard.kill();

    const newEvents = new Set<string>();
    lockCard.addListener('onStatus', () => newEvents.add('onStatus'));
    lockCard.addListener('onStopped', () => newEvents.add('onStopped'));
    lockCard.addListener('onLiveAudio', () => newEvents.add('onLiveAudio'));
    lockCard.addListener('onLiveAudioEnded', () => newEvents.add('onLiveAudioEnded'));
    await lockCard.start();
    lockCard.advance(30_000);
    lockCard.endLiveCopy('failed');
    await lockCard.stop();

    expect(oldEvents).toEqual([]);
    expect([...newEvents].sort()).toEqual(
      ['onLiveAudio', 'onLiveAudioEnded', 'onStatus', 'onStopped'].sort(),
    );
  });

  it('FakeLockCard_WhenAListenerStartsANewRecordingDuringAdvance_TheNewCopyGetsNothingOfIt', async () => {
    const { lockCard, ready, id } = await recording();
    let newId: string | null = null;
    lockCard.addListener('onLiveAudio', () => {
      if (newId) return;
      lockCard.emitStoppedFromCard();
      void lockCard.start().then((status) => (newId = status.id));
    });

    lockCard.advance(300_000);
    await Promise.resolve();

    expect(ready.map((audio) => audio.id)).toEqual([id]);
    expect(newId).not.toBeNull();
    expect(lockCard.getLiveAudio()).toMatchObject({ id: newId, readyMs: 0 });
  });

  it('FakeLockCard_LiveCopies_LeavesOutTheRunningCopy', async () => {
    const { lockCard, id } = await recording();
    lockCard.advance(30_000);

    expect(await lockCard.liveCopies()).toEqual([]);
    await lockCard.removeLiveCopy(id);
    await lockCard.recoverLiveCopy(id);

    expect(lockCard.getLiveAudio()?.id).toBe(id);
    expect(await lockCard.pendingStops()).toEqual([]);
    await lockCard.stop();
    expect(await lockCard.liveCopies()).toEqual([{ id, durationMs: 30_000 }]);
  });

  it('FakeLockCard_WhenKilled_TheSwitchSurvives', async () => {
    const { lockCard } = await recording();
    lockCard.kill();

    await lockCard.start();

    expect(lockCard.getLiveAudio()).not.toBeNull();
  });

  it('FakeLockCard_WhenARecoveredRecordingStartedOnTheLockScreen_KeepsThat', async () => {
    const lockCard = createFakeLockCard({ now: () => T0 });
    await lockCard.setLiveCopyEnabled(true);
    const { id } = await lockCard.startFromLockScreen();
    lockCard.advance(30_000);
    lockCard.kill();

    await lockCard.recoverLiveCopy(id as string);

    expect((await lockCard.pendingStops())[0].startedFrom).toBe('lockScreen');
  });

  it('FakeLockCard_WhenKilled_BookmarksDoNotReachTheNextRecording', async () => {
    const { lockCard } = await recording();
    lockCard.advance(1000);
    await lockCard.bookmark();
    lockCard.kill();

    await lockCard.start();
    lockCard.advance(1000);
    const stop = await lockCard.stop();

    expect(stop.bookmarksMs).toEqual([]);
  });

  it('FakeLockCard_WhenStopped_HasNoLiveAudioInsideOnStopped', async () => {
    const { lockCard } = await recording();
    const seen: (LiveAudio | null)[] = [];
    lockCard.addListener('onStopped', () => seen.push(lockCard.getLiveAudio()));

    await lockCard.stop();

    expect(seen).toEqual([null]);
  });

  it('FakeLockCard_WhenDiscarded_TheCopyIsGoneBeforeIdleIsReported', async () => {
    const { lockCard } = await recording();
    const seen: unknown[] = [];
    lockCard.addListener('onStatus', (status) => {
      if (status.phase === 'idle') void lockCard.liveCopies().then((copies) => seen.push(copies));
    });

    await lockCard.discard();
    await Promise.resolve();

    expect(seen).toEqual([[]]);
  });

  it('FakeLockCard_StopLikeNative_HidesTheStopUntilTheCopyEndIsTold', async () => {
    const { lockCard, id } = await recording();
    lockCard.advance(70_000);
    const seen: string[] = [];
    lockCard.addListener('onLiveAudioEnded', ({ reason }) => {
      seen.push(`ended ${reason} ${lockCard.getStatus().phase}`);
      void lockCard.pendingStops().then((stops) => seen.push(`hidden ${stops.length}`));
    });
    lockCard.addListener('onStopped', () => {
      void lockCard.pendingStops().then((stops) => seen.push(`stopped ${stops.length}`));
    });
    lockCard.addListener('onStatus', (status) => seen.push(`status ${status.phase}`));

    const stop = lockCard.stopLikeNative({ drifted: true });
    await Promise.resolve();
    await Promise.resolve();

    expect(stop.id).toBe(id);
    expect(seen).toEqual(['ended drifted idle', 'status idle', 'hidden 0', 'stopped 1']);
    expect(await lockCard.liveCopies()).toEqual([]);
  });

  it('FakeLockCard_StopLikeNative_WithoutDrift_KeepsTheCopyUntilRemoved', async () => {
    const { lockCard, ended, id } = await recording();
    lockCard.advance(40_000);

    lockCard.stopLikeNative();

    expect(ended).toEqual([]);
    expect(await lockCard.pendingStops()).toHaveLength(1);
    expect(await lockCard.liveCopies()).toEqual([{ id, durationMs: 40_000 }]);
    expect(lockCard.getStatus().phase).toBe('idle');
  });
});
