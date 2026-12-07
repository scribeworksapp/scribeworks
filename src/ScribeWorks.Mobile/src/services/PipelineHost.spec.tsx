import { createFakePendingNames } from '../core/speakers/fakePendingNames';
import { createFakeSpeakersApi } from '../core/speakers/fakeSpeakersApi';
import NetInfo from '@react-native-community/netinfo';
import { render, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import type { Stage } from '../core/pipeline/Pipeline';
import { createFakePipeline } from '../core/pipeline/fakePipeline';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import { createFakePowerPolicy } from '../core/transcribe/fakeTranscribe';
import { createFakeDeviceSources } from '../core/sources/fakeDeviceSources';
import { attachBackgroundCopy } from '../plaud/background/startBackgroundCopy';
import { checkBluetoothAccess } from '../plaud/ble/bluetoothAccess';
import { getPlaudDeviceStore } from './deviceSources';
import { createFakeLockedSync } from '../core/lockedSync/fakeLockedSync';
import { startLockedSync } from '../lockedSync/host';
import { createCoreFakeServices } from './coreFakeServices';
import { PipelineHost } from './PipelineHost';
import { ServicesProvider } from './ServicesProvider';
import { createPipeline, type HostedPipeline } from './pipeline';

jest.mock('../plaud/background/startBackgroundCopy', () => ({
  attachBackgroundCopy: jest.fn(() => jest.fn()),
}));

jest.mock('../plaud/ble/bluetoothAccess', () => ({
  // Not allowed unless a test says so, so the other tests never start a real scan.
  checkBluetoothAccess: jest.fn(async () => ({ granted: false, message: 'no' })),
  onBluetoothGranted: jest.fn(() => jest.fn()),
}));

function setup() {
  const pipeline = Object.assign(createFakePipeline(), { setActive: jest.fn() });
  const repo = createMemoryRepo();
  const power = createFakePowerPolicy();
  const session = createFakeSessionStore();
  const speakers = createFakeSpeakersApi();
  const pendingNames = createFakePendingNames();
  let onAppState: (state: AppStateStatus) => void = () => undefined;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
    onAppState = handler;
    return { remove: jest.fn() };
  });
  let onNetwork: () => void = () => undefined;
  jest.mocked(NetInfo.addEventListener).mockImplementation((handler) => {
    onNetwork = () => handler({} as never);
    return jest.fn();
  });
  return {
    pipeline: pipeline as HostedPipeline & typeof pipeline,
    repo,
    power,
    session,
    speakers,
    pendingNames,
    appState: (state: AppStateStatus) => onAppState(state),
    network: () => onNetwork(),
    mount: () =>
      render(
        <ServicesProvider overrides={{ pipeline, repo, power, session, speakers, pendingNames }}>
          <PipelineHost />
        </ServicesProvider>,
      ),
  };
}

const recording = {
  sourceKind: 'mic',
  sourceName: 'Phone mic',
  externalId: 'e1',
  title: 'Mic',
  recordedAt: '2026-12-05T07:15:00+07:00',
  durationMs: 1000,
  audioUri: 'file:///a.m4a',
  mimeType: 'audio/mp4',
} as const;

describe('pipeline host', () => {
  afterEach(() => jest.restoreAllMocks());

  it('attaches background copy on mount and detaches on unmount', async () => {
    const t = setup();
    const detach = jest.fn();
    jest.mocked(attachBackgroundCopy).mockReturnValueOnce(detach);
    const deviceSources = createFakeDeviceSources();

    const view = await render(
      <ServicesProvider
        overrides={{
          pipeline: t.pipeline,
          repo: t.repo,
          power: t.power,
          session: t.session,
          deviceSources,
        }}
      >
        <PipelineHost />
      </ServicesProvider>,
    );

    expect(attachBackgroundCopy).toHaveBeenCalledWith(deviceSources);
    expect(detach).not.toHaveBeenCalled();
    await view.unmount();
    expect(detach).toHaveBeenCalledTimes(1);
  });

  it('nearby: watch starts with the app and stops on unmount', async () => {
    const t = setup();
    let signal: AbortSignal | undefined;
    const watch = jest.fn((own: AbortSignal) => {
      signal = own;
      return new Promise<void>(() => undefined);
    });
    jest.spyOn(getPlaudDeviceStore(), 'watch').mockImplementation(watch);
    jest.spyOn(getPlaudDeviceStore(), 'hasPaired').mockResolvedValue(true);
    jest.mocked(checkBluetoothAccess).mockResolvedValueOnce({ granted: true });

    const view = await t.mount();

    await waitFor(() => expect(watch).toHaveBeenCalledTimes(1));
    expect(signal?.aborted).toBe(false);
    await view.unmount();
    expect(signal?.aborted).toBe(true);
  });

  it('nearby: does not scan or check Bluetooth before a recorder is paired', async () => {
    const t = setup();
    const watch = jest.fn(async () => undefined);
    jest.spyOn(getPlaudDeviceStore(), 'watch').mockImplementation(watch);
    jest.spyOn(getPlaudDeviceStore(), 'hasPaired').mockResolvedValue(false);
    jest.mocked(checkBluetoothAccess).mockClear();
    jest.mocked(checkBluetoothAccess).mockResolvedValue({ granted: true });

    await t.mount();
    await new Promise((resolve) => setImmediate(resolve));

    expect(checkBluetoothAccess).not.toHaveBeenCalled();
    expect(watch).not.toHaveBeenCalled();
    jest.mocked(checkBluetoothAccess).mockResolvedValue({ granted: false, message: 'no' });
  });

  it('nearby: does not scan while Bluetooth is not allowed', async () => {
    const t = setup();
    const watch = jest.fn(async () => undefined);
    jest.spyOn(getPlaudDeviceStore(), 'watch').mockImplementation(watch);
    jest.spyOn(getPlaudDeviceStore(), 'hasPaired').mockResolvedValue(true);

    await t.mount();
    await new Promise((resolve) => setImmediate(resolve));

    expect(watch).not.toHaveBeenCalled();
  });

  it('PipelineHost_ActiveWhileWindowOpenInBackground: a window keeps the pipeline on when the app leaves the front', async () => {
    const t = setup();
    const lockedSync = createFakeLockedSync();
    const pipeline = Object.assign(t.pipeline, {
      stop: jest.fn(async () => undefined),
      idle: jest.fn(async () => undefined),
    });
    const services = {
      ...createCoreFakeServices(),
      pipeline,
      repo: t.repo,
      power: t.power,
      session: t.session,
      lockedSync,
    };
    startLockedSync(services, {
      platform: 'android',
      appState: () => 'background',
      onAppState: () => () => undefined,
      onNetwork: () => () => undefined,
      now: () => 0,
    });
    await t.repo.add(recording);
    await render(
      <ServicesProvider overrides={services}>
        <PipelineHost />
      </ServicesProvider>,
    );

    t.appState('background');
    expect(pipeline.setActive).toHaveBeenLastCalledWith(false);

    await lockedSync.begin({ title: 't', text: 'x', progress: null, ongoing: true, action: null });
    t.appState('background');
    expect(pipeline.setActive).toHaveBeenLastCalledWith(true);
  });

  it('resumes on launch', async () => {
    const t = setup();

    await t.mount();

    expect(t.pipeline.resumes).toBe(1);
  });

  it('kicks on repo, foreground, power, network and session changes', async () => {
    const t = setup();
    await t.mount();
    let expected = t.pipeline.kicks;
    const expectKick = async () => {
      expected++;
      await waitFor(() => expect(t.pipeline.kicks).toBe(expected));
    };

    await t.repo.add(recording);
    await expectKick();
    t.appState('active');
    await expectKick();
    t.power.set({ charging: false });
    await expectKick();
    t.network();
    await expectKick();
    await t.session.clear();
    await expectKick();
  });

  it('a kick sends the names waiting to be sent', async () => {
    const t = setup();
    await t.pendingNames.add({ serverId: 's1', speakerId: 'speaker-3', name: 'Ines' });
    await t.mount();

    t.network();

    await waitFor(() => expect(t.speakers.calls).toHaveLength(1));
    expect(t.speakers.calls[0]).toEqual({ method: 'name', args: ['s1', 'speaker-3', 'Ines'] });
    expect(await t.pendingNames.list()).toEqual([]);
  });

  it('a name that fails to send in an unexpected way does not break the kick', async () => {
    const t = setup();
    await t.pendingNames.add({ serverId: 's1', speakerId: 'speaker-3', name: 'Ines' });
    t.speakers.name = async () => {
      throw new TypeError('boom');
    };
    await t.mount();
    const expected = t.pipeline.kicks + 1;

    t.network();

    await waitFor(() => expect(t.pipeline.kicks).toBe(expected));
    expect(await t.pendingNames.list()).toHaveLength(1);
  });

  it('does not kick for a progress update on a row that stays in its stage', async () => {
    const t = setup();
    await t.mount();
    const { recording: row } = await t.repo.add(recording);
    await waitFor(() => expect(t.pipeline.kicks).toBe(1));

    await t.repo.update(row.id, { progress: 0.5 });
    await t.repo.list();

    expect(t.pipeline.kicks).toBe(1);
  });

  describe('with the real pipeline', () => {
    function realSetup() {
      const t = setup();
      const repo = createMemoryRepo();
      const ran: string[] = [];
      let release: () => void = () => undefined;
      let gateOpen = Promise.resolve();
      const hold = () => {
        gateOpen = new Promise<void>((resolve) => (release = resolve));
      };
      const transcribe: Stage = {
        name: 'transcribe',
        accepts: (rec) => rec.stage === 'queued',
        run: async (rec, ctx) => {
          ran.push(`transcribe:${rec.externalId}`);
          await gateOpen;
          await ctx.repo.update(rec.id, { stage: 'transcribed' });
        },
      };
      const upload: Stage = {
        name: 'upload',
        accepts: (rec) => rec.stage === 'transcribed',
        run: async (rec, ctx) => {
          ran.push(`upload:${rec.externalId}`);
          await ctx.repo.update(rec.id, { stage: 'uploaded' });
        },
      };
      const pipeline = createPipeline({ repo, stages: [transcribe, upload] });
      const mount = () =>
        render(
          <ServicesProvider overrides={{ pipeline, repo, power: t.power, session: t.session }}>
            <PipelineHost />
          </ServicesProvider>,
        );
      const stages = async () => (await repo.list()).map((r) => `${r.externalId}:${r.stage}`);
      return { t, repo, ran, hold, release: () => release(), mount, stages };
    }
    const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

    it('stops on background when idle', async () => {
      const r = realSetup();
      await r.mount();

      r.t.appState('background');
      await r.repo.add({ ...recording, externalId: 'a' });
      await settle();

      expect(r.ran).toEqual([]);
      expect(await r.stages()).toEqual(['a:queued']);
      r.t.appState('active');
      await waitFor(async () => expect(await r.stages()).toEqual(['a:uploaded']));
      expect(r.ran).toEqual(['transcribe:a', 'upload:a']);
    });

    it('stops on background mid-stage: the running stage finishes and nothing else starts', async () => {
      const r = realSetup();
      r.hold();
      await r.mount();
      await r.repo.add({ ...recording, externalId: 'a' });
      await r.repo.add({ ...recording, externalId: 'b' });
      await waitFor(() => expect(r.ran).toEqual(['transcribe:a']));

      r.t.appState('background');
      r.release();
      await waitFor(async () => expect(await r.stages()).toContain('a:transcribed'));
      await settle();

      expect(r.ran).toEqual(['transcribe:a']);
      expect((await r.stages()).sort()).toEqual(['a:transcribed', 'b:queued']);
      r.t.appState('active');
      await waitFor(async () =>
        expect((await r.stages()).sort()).toEqual(['a:uploaded', 'b:uploaded']),
      );
    });
  });

  it('tells a hosted pipeline when the app leaves and returns to the foreground', async () => {
    const t = setup();
    await t.mount();

    t.appState('background');
    expect(t.pipeline.setActive).toHaveBeenLastCalledWith(false);
    const kicks = t.pipeline.kicks;
    t.appState('active');

    expect(t.pipeline.setActive).toHaveBeenLastCalledWith(true);
    expect(t.pipeline.kicks).toBe(kicks + 1);
  });
});
