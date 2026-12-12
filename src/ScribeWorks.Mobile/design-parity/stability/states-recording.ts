import { createElement } from 'react';
import { scenario } from '../areas/lazy';
import { harness } from '../harnessState';
import type { Scenario } from '../scenario';

// The recording lane's sweeps over states (?live= is a state, not only a number). Names start `stab-states-recording-`.
// Seeds import the app lazily: screens.spec.ts loads this file in plain Node.

const nav = { title: 'Design review: onboarding', back: true };

// ?live= is "<stage>[:<progress>]", or "model" for a queued recording whose speech model is not on the phone.
async function pipeline() {
  const seeds = await import('../seeds');
  const services = await seeds.seedRecording();
  const [stage, progress] = (harness.live ?? 'queued').split(':');
  const waiting = stage === 'model';
  await services.repo?.update('r1', {
    stage: waiting ? 'queued' : (stage as never),
    progress: Number(progress ?? 0),
    audioUploaded: false,
  });
  if (!waiting) return services;
  const { createFakeModelStore } = await import('../../src/core/transcribe/fakeTranscribe');
  const models = createFakeModelStore();
  models.state = () => ({ status: 'missing', progress: 0 });
  return { ...services, models };
}

// The clean-up views the server can answer, by contract file name.
async function cleanupView(
  name: string,
): Promise<import('../../src/core/cleanup/types').CleanupView> {
  const files = {
    failed: () => import('../../../contracts/cleanup/cleanup-failed.json'),
    'kept-raw': () => import('../../../contracts/cleanup/cleanup-kept-raw.json'),
    none: () => import('../../../contracts/cleanup/cleanup-none.json'),
    'not-set-up': () => import('../../../contracts/cleanup/cleanup-not-set-up.json'),
    off: () => import('../../../contracts/cleanup/cleanup-off.json'),
    partial: () => import('../../../contracts/cleanup/cleanup-partial.json'),
    queued: () => import('../../../contracts/cleanup/cleanup-queued.json'),
    ready: () => import('../../../contracts/cleanup/cleanup-ready.json'),
    running: () => import('../../../contracts/cleanup/cleanup-running.json'),
    'vocabulary-changed': () =>
      import('../../../contracts/cleanup/cleanup-vocabulary-changed.json'),
  } as const;
  return (await files[name as keyof typeof files]()).default as never;
}

// The done recording on the server, with the server's speakers in `speakers` and clean-up in the given view. A
// `running:<percent>` view carries that percent. Nothing here makes a banner, so a change in the lines is the status line's.
async function onServer(
  cleanup: string,
  speakers: { state: 'done' | 'queued' | 'running'; pct?: number | null } = { state: 'done' },
) {
  const seeds = await import('../seeds');
  const services = await seeds.seedSpeakersDone();
  const [name, percent] = cleanup.split(':');
  const view = await cleanupView(name);
  if (percent && view.progress) view.progress = { ...view.progress, percent: Number(percent) };
  if (view.state === 'running' && percent) view.pillLabel = `Cleaning up ${percent}%`;
  (services.api as ReturnType<typeof seeds.apiWithNoSummary>).cleanups.set('server-1', view);
  const read = services.speakers!.get;
  services.speakers!.get = async (serverId) => {
    const got = await read(serverId);
    return {
      ...got,
      speakers: {
        ...got.speakers,
        state: speakers.state,
        progressPct: speakers.pct ?? null,
      },
    };
  };
  return services;
}

// One page visit that the spec drives from outside: the recording starts in the stage ?live= names ("transcribing" or
// "uploaded"), and the spec then changes the stage on `window.visit.repo` and the server's speakers on `visit.speakers`.
async function visit() {
  const seeds = await import('../seeds');
  const services = await seeds.seedSpeakersDone();
  const state = { speakers: 'done' as 'done' | 'running' | 'failed', repo: services.repo! };
  const read = services.speakers!.get;
  services.speakers!.get = async (serverId) => {
    const got = await read(serverId);
    return {
      ...got,
      speakers: {
        ...got.speakers,
        state: state.speakers,
        progressPct: state.speakers === 'running' ? 40 : null,
      },
    };
  };
  (window as unknown as { visit: typeof state }).visit = state;
  if (harness.live === 'transcribing') {
    await services.repo?.update('r1', {
      stage: 'transcribing',
      progress: 0.4,
      serverId: undefined,
      audioUploaded: false,
    });
  }
  return services;
}

export const scenarios: Record<string, Scenario> = {
  // The status line through one visit: ?live= is where the visit starts, "transcribing" or "uploaded".
  'stab-states-recording-visit': scenario({
    screen: (s) => s.recordingAt1048,
    nav,
    seed: () => visit,
  }),
  // The status line through a whole run, and the first line of the transcript under it.
  'stab-states-recording-status': scenario({
    screen: (s) => s.recordingAt1048,
    nav,
    seed: () => pipeline,
  }),
  // The follow-up status lines: ?live= is "<kind>[:<number>]". `server` is finding speakers on the server (queued,
  // running, running:<percent>), `cleanup` is clean-up (queued, running:<percent>).
  'stab-states-recording-followup': scenario({
    screen: (s) => s.recordingAt1048,
    nav,
    seed: () => async () => {
      const [kind, step = '', percent] = (harness.live ?? 'cleanup:queued').split(':');
      if (kind === 'server') {
        return onServer('ready', {
          state: step === 'queued' ? 'queued' : 'running',
          pct: percent === undefined ? null : Number(percent),
        });
      }
      return onServer(percent === undefined ? step : `${step}:${percent}`);
    },
  }),
  // The tab row's end: ?live= is the clean-up view (a contract file name).
  'stab-states-recording-cleanup-label': scenario({
    screen: (s) => s.recordingAt1048,
    nav,
    seed: () => () => onServer(harness.live ?? 'ready'),
  }),
  // The phone finds speakers again and the status line follows it: ?live= is the phone's progress (0 to 1). The banner
  // under it ("Speakers · finding 40%") shares the state.
  'stab-states-recording-phone-retry': {
    ...scenario({
      screen: (s) => s.recordingAt1048,
      nav,
      seed: () => async () => {
        const seeds = await import('../seeds');
        const services = await seeds.seedRecording();
        await services.repo?.update('r1', {
          audioUploaded: false,
          speakers: {
            state: 'failed',
            tries: 2,
            engine: null,
            expected: null,
            count: 0,
            names: {},
            where: 'server',
          },
        });
        const progress = Number(harness.live ?? 0);
        const speakerRetry = {
          canRetry: () => true,
          retry: (_id: string, onProgress?: (fraction: number) => void) => {
            onProgress?.(progress);
            return new Promise<void>(() => undefined);
          },
        };
        return { ...services, speakerRetry };
      },
    }),
    after: async () => {
      const find = () =>
        [...document.querySelectorAll<HTMLElement>('[role="button"]')].find(
          (el) => el.textContent === 'Try again',
        );
      for (let i = 0; i < 100 && !find(); i++) await new Promise((r) => setTimeout(r, 50));
      find()?.click();
    },
  },
  // ?live= is "<parts done>:<parts total>" of a summary being made.
  'stab-states-recording-summary': scenario({
    screen: (s) => s.recordingScreen,
    nav,
    seed: () => async () => {
      const seeds = await import('../seeds');
      const running = (await import('../../../contracts/summaries/summary-card-running.json'))
        .default;
      const [done, total] = (harness.live ?? '1:12').split(':').map(Number);
      return seeds.seedSummaryRecording(
        {
          ...running,
          stateLabel: total > 1 ? `Summarising part ${done + 1} of ${total}` : 'Summarising',
          partsDone: done,
          partsTotal: total,
        } as never,
        'Lecture 6: Consensus and Raft',
        ['file', 'Files'],
      )();
    },
  }),
  // The page header: ?live= is the stage, "<stage>[:<progress>]", or "model" (queued, speech model not on the phone).
  'stab-states-recording-header': scenario({
    screen: (s) => s.recordingAt1048,
    nav,
    seed: () => pipeline,
  }),
  // The page from its preview (the list's row, before the recording has loaded) to the loaded recording: ?live= is
  // "preview" or "loaded".
  'stab-states-recording-preview': scenario({
    screen: (s) => s.recordingAt1048,
    nav,
    seed: () => async () => {
      const seeds = await import('../seeds');
      const [{ whenLabel }, { durationLabel }] = await Promise.all([
        import('../../src/screens/recording/segmentLogic'),
        import('../../src/screens/home/recordingRows'),
      ]);
      const services = await seeds.seedRecording();
      const rec = (await services.repo!.get('r1'))!;
      harness.params = {
        id: 'r1',
        title: rec.title,
        when: whenLabel(rec.recordedAt, new Date(`${seeds.mockupsDay}T10:48:00+07:00`)),
        duration: durationLabel(rec.durationMs),
        sourceKind: rec.sourceKind,
        sourceName: rec.sourceName,
        stage: rec.stage,
      };
      if (harness.live !== 'preview') return services;
      return { repo: { ...services.repo!, get: () => new Promise(() => undefined) } as never };
    },
  }),
  // Every banner the page can show, one under the other, each with a line below it. ?live= is "idle", "busy" (the
  // button is waiting for its call) or "more" (+2 behind it).
  'stab-states-recording-banners': {
    Screen: () => {
      const { Banner, Text, View, banners } = bannerPieces!;
      const busy = harness.live === 'busy';
      const more = harness.live === 'more' ? 2 : undefined;
      return createElement(
        View,
        { style: { padding: 16, gap: 8 } },
        ...banners.map((b, i) =>
          createElement(
            View,
            { key: i, style: { gap: 4 } },
            createElement(Banner, {
              testID: `banner-${i}`,
              tone: b.tone,
              text: b.text,
              action: b.action
                ? { label: b.action.label, busy, onPress: () => undefined }
                : undefined,
              more,
              onMore: () => undefined,
            }),
            createElement(Text, { testID: `below-banner-${i}` }, 'Below the banner'),
          ),
        ),
      );
    },
    seed: async () => {
      const [{ Banner }, notices, rn, ...views] = await Promise.all([
        import('../../src/theme/Banner'),
        import('../../src/screens/recording/recordingNotices'),
        import('react-native'),
        cleanupView('failed'),
        cleanupView('off'),
        cleanupView('partial'),
        cleanupView('vocabulary-changed'),
      ]);
      const base: import('../../src/screens/recording/recordingNotices').NoticeInput = {
        onServer: true,
        stage: 'uploaded',
        progress: 1,
        audioUploaded: false,
        hasAudio: true,
        waitingForModel: false,
        speakersState: 'none',
        serverSpeakersPct: null,
        speakersFailure: null,
        phoneFallback: false,
        noticeUploading: false,
        retryProgress: null,
        retryError: null,
        canTryAgain: false,
        summaryFailure: null,
        cleanup: null,
        onTranscript: true,
      };
      const speakers = (state: 'failed' | 'skipped', reason?: 'too_slow' | 'no_models') => ({
        state,
        tries: 2,
        engine: null,
        expected: null,
        count: 0,
        names: {},
        where: null,
        reason,
      });
      const inputs: Partial<typeof base>[] = [
        {
          onServer: false,
          stage: 'failed',
          error: { stage: 'upload', message: 'Server unreachable' },
        },
        {
          onServer: false,
          stage: 'failed',
          error: {
            stage: 'transcribe',
            message: 'The speech model ran out of memory on this phone',
          },
        },
        { onServer: false, stage: 'failed', error: { stage: 'copy', message: 'Not enough space' } },
        { speakersState: 'needs_audio', error: { stage: 'upload', message: 'x' } },
        { phoneFallback: true, phoneSpeakers: speakers('failed'), canTryAgain: true },
        { phoneFallback: true, phoneSpeakers: speakers('failed') },
        { phoneFallback: true, phoneSpeakers: speakers('skipped', 'too_slow'), hasAudio: false },
        { phoneFallback: true, phoneSpeakers: speakers('skipped', 'no_models') },
        { retryProgress: 0.4, phoneSpeakers: speakers('failed') },
        { speakersState: 'needs_audio' },
        { speakersState: 'needs_audio', noticeUploading: true },
        { speakersState: 'needs_audio', hasAudio: false },
        { speakersFailure: 'pending' },
        { speakersFailure: 'other' },
        { speakersState: 'failed' },
        { summaryFailure: 'offline' },
        { summaryFailure: 'failed' },
        ...views.map((cleanup) => ({ cleanup })),
      ];
      const banners = inputs
        .map((input) => notices.recordingNotices({ ...base, ...input }).notices[0])
        .filter((n) => n !== undefined);
      bannerPieces = { Banner, Text: rn.Text, View: rn.View, banners };
      return {};
    },
  },
  // The Processing sheet's steps through a run, with the phone's speakers: ?live= is
  // "<stage>[:<progress>[:<speakers>[:model]]]", speakers being running, done, failed or skipped.
  'stab-states-recording-steps': {
    Screen: () => createElement(stepsPieces!.ProcessingSteps, stepsPieces!.props),
    seed: async () => {
      const [{ createMemoryRepo }, { ProcessingSteps }] = await Promise.all([
        import('../../src/core/recordings/memoryRepo'),
        import('../../src/screens/recording/speakers/ProcessingSteps'),
      ]);
      const day = '2026-12-07';
      const repo = createMemoryRepo({ now: () => `${day}T10:36:00+07:00`, newId: () => 'rec-1' });
      const { recording } = await repo.add({
        title: 'Weekly planning',
        sourceKind: 'mic',
        sourceName: 'Phone mic',
        recordedAt: `${day}T10:00:00+07:00`,
        durationMs: 1915000,
        externalId: 'a',
        audioUri: 'file:///harness/a.m4a',
        mimeType: 'audio/mp4',
      });
      const [stage, progress = '0', speakers = 'running', model] = (harness.live ?? 'queued').split(
        ':',
      );
      await repo.update(recording.id, {
        stage: stage as never,
        progress: Number(progress),
        speakers: {
          state: speakers as never,
          tries: 1,
          engine: 'phone:pyannote-segmentation-3.0',
          expected: null,
          count: speakers === 'done' ? 3 : 0,
          names: {},
          where: speakers === 'done' ? 'phone' : 'server',
        },
      });
      stepsPieces = {
        ProcessingSteps,
        props: { rec: (await repo.get(recording.id))!, waitingForModel: model === 'model' },
      };
      return {};
    },
  },
  // The phone's speakers panel: ?live= is how many speakers the phone found (the lines go round them).
  'stab-states-recording-panel': scenario({
    screen: (s) => s.recordingAt1048,
    nav,
    seed: () => async () => {
      const [{ createMemoryRepo }, { createFakeSpeakerRerun }] = await Promise.all([
        import('../../src/core/recordings/memoryRepo'),
        import('../../src/core/speakers/fakeSpeakerRerun'),
      ]);
      const count = Number(harness.live ?? 2);
      const repo = createMemoryRepo({ newId: () => 'r1' });
      const { recording } = await repo.add({
        title: 'Design review: onboarding',
        sourceKind: 'mic',
        sourceName: 'Phone mic',
        recordedAt: '2026-12-05T10:00:00+07:00',
        durationMs: 1694000,
        externalId: 'a',
        audioUri: 'file:///harness/a.m4a',
        mimeType: 'audio/mp4',
      });
      await repo.update(recording.id, {
        stage: 'uploaded',
        serverId: 'server-1',
        audioUploaded: false,
        speakers: {
          state: 'done',
          tries: 1,
          engine: 'phone:pyannote-segmentation-3.0',
          expected: null,
          count,
          names: {},
          where: 'phone',
        },
      });
      const lines = Array.from({ length: 12 }, (_, i) => ({
        startMs: i * 8000,
        endMs: (i + 1) * 8000,
        text: `Thanks for doing this at the end of the day, line ${i + 1}.`,
        speaker: (i % count) + 1,
      }));
      await repo.appendSegments(recording.id, lines);
      await repo.saveTurns(
        recording.id,
        lines.map(({ startMs, endMs, speaker }) => ({ startMs, endMs, speaker })),
      );
      harness.params = { id: recording.id };
      harness.player = { playing: false, currentTime: 0 };
      return { repo, speakerRerun: createFakeSpeakerRerun(() => 'phone') };
    },
  }),
  // The People sheet (opened from the panel's Change): ?live= is "idle", "saving" (the run has not answered) or "error" (it failed).
  'stab-states-recording-people': {
    ...scenario({
      screen: (s) => s.recordingAt1048,
      nav,
      seed: () => async () => {
        const panel = await scenarios['stab-states-recording-panel'].seed!();
        return {
          ...panel,
          speakerRerun: {
            where: () => 'phone' as const,
            rerun: () =>
              harness.live === 'error'
                ? Promise.reject(new Error('The speaker models are not on this phone'))
                : new Promise<void>(() => undefined),
          },
        };
      },
    }),
    after: async () => {
      const find = (testId: string) =>
        document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
      const wait = () => new Promise((r) => setTimeout(r, 60));
      for (let i = 0; i < 100 && !find('change-people'); i++) await wait();
      find('change-people')?.click();
      if (harness.live !== 'saving' && harness.live !== 'error') return;
      const run = () =>
        [...document.querySelectorAll<HTMLElement>('[role="button"]')].find((el) =>
          el.textContent?.startsWith('Find again with'),
        );
      for (let i = 0; i < 100 && !run(); i++) await wait();
      run()?.click();
    },
  },
  // The clean-up mode sheet (opened from the tab row's label): ?live= is "idle", "saving" (the server has not answered) or "error" (it refused).
  'stab-states-recording-mode': {
    ...scenario({
      screen: (s) => s.recordingAt1048,
      nav,
      seed: () => async () => {
        const services = await onServer('ready');
        (services.api as { startCleanup: unknown }).startCleanup = () =>
          harness.live === 'error'
            ? Promise.reject(new Error('refused'))
            : new Promise(() => undefined);
        return services;
      },
    }),
    after: async () => {
      const wait = () => new Promise((r) => setTimeout(r, 60));
      const pill = () => document.querySelector<HTMLElement>('[data-testid="cleanup-pill"]');
      for (let i = 0; i < 100 && !pill(); i++) await wait();
      pill()?.closest<HTMLElement>('[role="button"]')?.click();
      if (harness.live !== 'saving' && harness.live !== 'error') return;
      const option = () =>
        [...document.querySelectorAll<HTMLElement>('[role="radio"]')].find((el) =>
          el.textContent?.startsWith('Verbatim'),
        );
      for (let i = 0; i < 100 && !option(); i++) await wait();
      option()?.click();
    },
  },
};

type Notice = import('../../src/screens/recording/recordingNotices').RecordingNotice;
let bannerPieces:
  | {
      Banner: typeof import('../../src/theme/Banner').Banner;
      Text: typeof import('react-native').Text;
      View: typeof import('react-native').View;
      banners: Notice[];
    }
  | undefined;

let stepsPieces:
  | {
      ProcessingSteps: typeof import('../../src/screens/recording/speakers/ProcessingSteps').ProcessingSteps;
      props: import('../../src/screens/recording/speakers/ProcessingSteps').ProcessingStepsProps;
    }
  | undefined;
