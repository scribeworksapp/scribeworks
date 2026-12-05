import NetInfo from '@react-native-community/netinfo';
import { render, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { createFakePipeline } from '../core/pipeline/fakePipeline';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import { createFakePowerPolicy } from '../core/transcribe/fakeTranscribe';
import { PipelineHost } from './PipelineHost';
import { ServicesProvider } from './ServicesProvider';
import type { HostedPipeline } from './pipeline';

function setup() {
  const pipeline = Object.assign(createFakePipeline(), { setActive: jest.fn() });
  const repo = createMemoryRepo();
  const power = createFakePowerPolicy();
  const session = createFakeSessionStore();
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
    appState: (state: AppStateStatus) => onAppState(state),
    network: () => onNetwork(),
    mount: () =>
      render(
        <ServicesProvider overrides={{ pipeline, repo, power, session }}>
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

  it('does not kick for a progress update on a row that stays in its stage', async () => {
    const t = setup();
    await t.mount();
    const { recording: row } = await t.repo.add(recording);
    await waitFor(() => expect(t.pipeline.kicks).toBe(1));

    await t.repo.update(row.id, { progress: 0.5 });
    await t.repo.list();

    expect(t.pipeline.kicks).toBe(1);
  });

  it('stops on background when idle', async () => {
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
