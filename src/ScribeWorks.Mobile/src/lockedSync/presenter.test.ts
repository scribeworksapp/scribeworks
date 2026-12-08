import { describe, expect, it } from 'vitest';
import type { PresenterContext } from '../core/lockedSync/LockCardPresenter';
import type { LocalRecording, PipelineStage } from '../core/recordings/types';
import { createLockCardPresenter } from './presenter';

const ctx: PresenterContext = {
  platform: 'android',
  useMobileData: false,
  serverHost: 'scribe.example.com',
  signedIn: true,
  hot: false,
  battery: 0.8,
  charging: false,
  budgetUsed: false,
  mobileDataOnce: new Set(),
};

let n = 0;
function row(stage: PipelineStage, extra: Partial<LocalRecording> = {}): LocalRecording {
  n += 1;
  return {
    id: `r${n}`,
    sourceKind: 'recorder',
    sourceName: 'SECRET source',
    externalId: `e${n}`,
    title: 'SECRET title',
    recordedAt: `2026-12-06T10:0${n}:00Z`,
    durationMs: 1000,
    audioUri: null,
    mimeType: 'audio/m4a',
    stage,
    progress: 0,
    audioUploaded: false,
    createdAt: `2026-12-06T10:0${n}:00Z`,
    sendToWebhooks: true,
    ...extra,
  } as LocalRecording;
}

const present = createLockCardPresenter().present;

describe('presenter', () => {
  it('Presenter_Transcribing_AndroidText', () => {
    const r = present([row('transcribing', { progress: 0.42 }), row('queued')], ctx);
    expect(r.phase).toBe('working');
    expect(r.card).toEqual({
      title: 'Transcribing 42%',
      text: '1 of 2 · then uploads to scribe.example.com',
      progress: 0.42,
      ongoing: true,
      action: null,
    });
    expect(r.schedule).toBeNull();
  });

  it('Presenter_Transcribing_IosText', () => {
    const r = present([row('transcribing'), row('queued')], { ...ctx, platform: 'ios' });
    expect(r.card?.text).toBe('ScribeWorks · 1 of 2 · then uploads');
    expect(r.card?.title).toBe('Transcribing');
  });

  it('Presenter_Uploading_AndroidText', () => {
    const r = present([row('uploaded'), row('uploading'), row('transcribed')], ctx);
    expect(r.phase).toBe('working');
    expect(r.card?.title).toBe('Uploading');
    expect(r.card?.text).toBe('1 of 2 · to scribe.example.com');
    expect(r.card?.progress).toBeNull();
  });

  it('Presenter_Uploading_IosText', () => {
    const r = present([row('uploading'), row('transcribed')], { ...ctx, platform: 'ios' });
    expect(r.card?.text).toBe('ScribeWorks · 1 of 2');
  });

  it('Presenter_WaitingWifi_UseMobileData', () => {
    const r = present([row('transcribed'), row('waiting_network')], ctx);
    expect(r.phase).toBe('waiting');
    expect(r.card).toEqual({
      title: '2 waiting for Wi-Fi',
      text: "Transcribed. Uploads when you're on Wi-Fi.",
      progress: null,
      ongoing: false,
      action: { id: 'use_mobile_data', label: 'Use mobile data' },
    });
    expect(r.schedule).toEqual({ reason: 'wifi', delayMs: 0 });
  });

  it('Presenter_FailedUpload_TryAgain', () => {
    const failed = row('failed', { error: { stage: 'upload', message: 'x' } });
    const r = present([failed], { ...ctx, useMobileData: true });
    expect(r.phase).toBe('waiting');
    expect(r.card?.title).toBe("Couldn't reach scribe.example.com");
    expect(r.card?.action).toEqual({ id: 'try_again', label: 'Try again' });
    expect(r.schedule?.reason).toBe('network');
    expect(r.widget.toSync).toBe(1);
  });

  it('a failed transcription is not pending', () => {
    const r = present([row('failed', { error: { stage: 'transcribe', message: 'x' } })], ctx);
    expect(r.phase).toBe('done');
  });

  it('waiting_network without mobile data stays the Wi-Fi wait', () => {
    const r = present([row('waiting_network')], ctx);
    expect(r.phase).toBe('waiting');
    expect(r.card?.action).toEqual({ id: 'use_mobile_data', label: 'Use mobile data' });
    expect(r.schedule).toEqual({ reason: 'wifi', delayMs: 0 });
  });

  it('waiting_network with mobile data allowed is a network wait, not work', () => {
    for (const over of [{ useMobileData: true }, { mobileDataOnce: new Set(['once']) }]) {
      const r = present([row('waiting_network', { id: 'once' })], { ...ctx, ...over });
      expect(r.phase).toBe('waiting');
      expect(r.card?.action).toEqual({ id: 'try_again', label: 'Try again' });
      expect(r.schedule).toEqual({ reason: 'network', delayMs: 0 });
    }
  });

  it('schedule is null on iOS for every wait', () => {
    const ios = { ...ctx, platform: 'ios' as const };
    const waits = [
      present([row('transcribed')], ios),
      present([row('waiting_network')], { ...ios, useMobileData: true }),
      present([row('waiting_approval')], ios),
      present([row('queued')], { ...ios, battery: 0.1 }),
      present([row('queued')], { ...ios, budgetUsed: true }),
    ];
    for (const r of waits) {
      expect(r.phase).toBe('waiting');
      expect(r.schedule).toBeNull();
    }
  });

  it('Presenter_Approval', () => {
    const r = present([row('waiting_approval')], ctx);
    expect(r.phase).toBe('waiting');
    expect(r.card?.title).toBe('Waiting for approval');
    expect(r.schedule).toEqual({ reason: 'later', delayMs: 3_600_000 });
  });

  it('Presenter_Hot_IsWorking', () => {
    const a = present([row('transcribing', { progress: 0.61 }), row('queued')], {
      ...ctx,
      hot: true,
    });
    expect(a.phase).toBe('working');
    expect(a.card?.title).toBe('Paused · phone hot');
    expect(a.card?.text).toBe('1 of 2 at 61%. Carries on when it cools down.');
    expect(a.schedule).toBeNull();
    const b = present([row('paused_hot', { progress: 0.61 })], ctx);
    expect(b.phase).toBe('working');
    expect(b.card?.title).toBe('Paused · phone hot');
  });

  it('Presenter_Battery_SchedulesCharging', () => {
    const r = present([row('paused_battery')], { ...ctx, battery: 0.18 });
    expect(r.phase).toBe('waiting');
    expect(r.card?.title).toBe('Paused · battery 18%');
    expect(r.card?.text).toBe('Carries on above 20% or when charging.');
    expect(r.schedule).toEqual({ reason: 'charging', delayMs: 0 });
    expect(present([row('queued')], { ...ctx, battery: 0.18, charging: true }).phase).toBe(
      'working',
    );
  });

  it('Presenter_Budget_NoButton', () => {
    const r = present([row('transcribed')], { ...ctx, budgetUsed: true });
    expect(r.phase).toBe('waiting');
    expect(r.card).toEqual({
      title: 'Paused',
      text: 'Carries on later',
      progress: null,
      ongoing: false,
      action: null,
    });
    expect(r.schedule).toEqual({ reason: 'later', delayMs: 3_600_000 });
  });

  it('Presenter_SignedOut', () => {
    const r = present([row('transcribed')], { ...ctx, signedIn: false });
    expect(r.phase).toBe('waiting');
    expect(r.card?.title).toBe('Sign in to upload');
    expect(r.schedule).toBeNull();
  });

  it('Presenter_Done', () => {
    const r = present(
      [row('uploaded', { uploadedAt: '2026-12-06T11:00:00Z' }), row('queued', { deletedAt: 'x' })],
      ctx,
    );
    expect(r.phase).toBe('done');
    expect(r.card?.title).toBe('Synced');
    expect(r.card?.progress).toBeNull();
    expect(r.schedule).toBeNull();
  });

  it('Presenter_MobileDataOnceCountsAsWorking', () => {
    const a = row('transcribed');
    const b = row('transcribed');
    const r = present([a, b], { ...ctx, mobileDataOnce: new Set([a.id]) });
    expect(r.phase).toBe('working');
    expect(r.card?.title).toBe('Uploading');
    expect(r.card?.text).toBe('1 of 2 · to scribe.example.com');
  });

  it('Presenter_WidgetWaiting_EachBranchWritesItsReason', () => {
    const waitingOf = (rows: LocalRecording[], over: Partial<PresenterContext> = {}) =>
      present(rows, { ...ctx, ...over }).widget.waiting;
    expect(waitingOf([row('transcribed')])).toBe('wifi');
    expect(
      waitingOf([row('failed', { error: { stage: 'upload', message: 'x' } })], {
        useMobileData: true,
      }),
    ).toBe('network');
    expect(waitingOf([row('queued')], { battery: 0.1 })).toBe('charging');
    expect(waitingOf([row('transcribed')], { signedIn: false })).toBe('signIn');
    expect(waitingOf([row('waiting_approval')])).toBe('approval');
    expect(waitingOf([row('transcribed')], { budgetUsed: true })).toBe('later');
  });

  it('Presenter_WidgetWaiting_SyncingAndIdleWriteNull', () => {
    expect(present([row('transcribing')], ctx).widget.waiting).toBeNull();
    expect(present([row('queued')], { ...ctx, hot: true }).widget.waiting).toBeNull();
    expect(present([row('uploading')], ctx).widget.waiting).toBeNull();
    expect(present([row('uploaded')], ctx).widget.waiting).toBeNull();
  });

  it('Presenter_NeverShowsTitles', () => {
    const cases: [LocalRecording[], Partial<PresenterContext>][] = [
      [[row('transcribing')], {}],
      [[row('transcribing')], { platform: 'ios' }],
      [[row('uploading')], {}],
      [[row('transcribed')], {}],
      [[row('failed', { error: { stage: 'upload', message: 'SECRET' } })], {}],
      [[row('waiting_approval')], {}],
      [[row('queued')], { hot: true }],
      [[row('queued')], { battery: 0.1 }],
      [[row('queued')], { budgetUsed: true }],
      [[row('transcribed')], { signedIn: false }],
      [[row('uploaded')], {}],
    ];
    for (const [rows, over] of cases) {
      const r = present(rows, { ...ctx, ...over });
      expect(JSON.stringify(r)).not.toContain('SECRET');
    }
  });

  it('Presenter_WidgetSnapshot', () => {
    const r = present(
      [
        row('uploaded', { uploadedAt: '2026-12-06T09:00:00Z' }),
        row('uploaded', { uploadedAt: '2026-12-06T11:00:00Z' }),
        row('uploaded', { uploadedAt: '2026-12-07T01:00:00Z', deletedAt: 'x' }),
        row('queued'),
        row('transcribed'),
      ],
      ctx,
    );
    expect(r.widget).toEqual({ toSync: 2, lastSyncAt: '2026-12-06T11:00:00Z', waiting: null });
    expect(present([], ctx).widget).toEqual({ toSync: 0, lastSyncAt: null, waiting: null });
  });

  it('orders rows by createdAt, then recordedAt, then id', () => {
    const base = { createdAt: '2026-12-06T10:00:00Z', recordedAt: '2026-12-06T10:00:00Z' };
    const position = (older: Partial<LocalRecording>) => {
      const current = row('transcribing', { ...base, id: 'm' });
      const other = row('queued', { ...base, id: 'm2', ...older });
      return present([current, other], ctx).card?.text.slice(0, 6);
    };
    // The other row is older by createdAt even though it is newer by recordedAt and id.
    expect(
      position({ createdAt: '2026-12-06T09:00:00Z', recordedAt: '2026-12-06T11:00:00Z' }),
    ).toBe('2 of 2');
    // Same createdAt: older recordedAt wins.
    expect(position({ recordedAt: '2026-12-06T09:00:00Z' })).toBe('2 of 2');
    expect(position({ recordedAt: '2026-12-06T11:00:00Z' })).toBe('1 of 2');
    // Same createdAt and recordedAt: id decides.
    expect(position({ id: 'a' })).toBe('2 of 2');
    expect(position({ id: 'z' })).toBe('1 of 2');
  });
});

describe('presenter diarizing', () => {
  it('Presenter_Diarizing_AndroidText', () => {
    const r = present(
      [
        row('diarizing', {
          progress: 0.4,
          speakers: {
            state: 'running',
            tries: 1,
            engine: null,
            expected: null,
            count: 0,
            names: {},
            where: null,
          },
        }),
        row('queued'),
      ],
      ctx,
    );
    expect(r.phase).toBe('working');
    expect(r.card?.title).toBe('Finding speakers 40%');
    expect(r.card?.text).toBe('1 of 2 · then uploads to scribe.example.com');
    expect(r.card?.progress).toBeCloseTo(0.16);
    expect(r.card?.ongoing).toBe(true);
  });

  it('Presenter_Diarizing_IosTitleHasNoPercent', () => {
    const r = present([row('diarizing', { progress: 0.4 })], { ...ctx, platform: 'ios' });
    expect(r.card?.title).toBe('Finding speakers');
  });

  it('Presenter_Diarizing_HotReusesPausedWords', () => {
    const r = present([row('diarizing', { progress: 0.4 })], { ...ctx, hot: true });
    expect(r.phase).toBe('working');
    expect(r.card?.title).toBe('Paused · phone hot');
  });
});
