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
    lockCard.advance(70_000);
    const sent = ready.length;

    lockCard.kill();
    lockCard.advance(60_000);

    expect(lockCard.getStatus().phase).toBe('idle');
    expect(lockCard.getLiveAudio()).toBeNull();
    expect(await lockCard.pendingStops()).toEqual([]);
    expect(await lockCard.liveCopies()).toEqual([{ id, durationMs: 70_000 }]);
    expect(ready).toHaveLength(sent);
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

    await lockCard.recoverLiveCopy(id);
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
});
