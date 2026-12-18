import { act, render } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { createFakePipeline } from '../core/pipeline/fakePipeline';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import type { PipelineStage } from '../core/recordings/types';
import { useServerCheckKick } from './useServerCheckKick';

function Probe({
  repo,
  pipeline,
}: {
  repo: RecordingsRepo;
  pipeline: ReturnType<typeof createFakePipeline>;
}) {
  useServerCheckKick(repo, pipeline, 1000);
  return null;
}

async function addRow(repo: RecordingsRepo, stage: PipelineStage, externalId = 'e1') {
  await repo.add({
    sourceKind: 'mic',
    sourceName: 'Phone mic',
    externalId,
    title: 'T',
    recordedAt: '2026-12-18T07:00:00+07:00',
    durationMs: 1000,
    audioUri: null,
    mimeType: 'audio/mp4',
    stage,
  });
}

function setup(initial: AppStateStatus = 'active') {
  jest.useFakeTimers();
  let onChange: (state: AppStateStatus) => void = () => undefined;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
    onChange = handler;
    return { remove: jest.fn() };
  });
  Object.defineProperty(AppState, 'currentState', { value: initial, configurable: true });
  const repo = createMemoryRepo();
  const pipeline = createFakePipeline();
  const advance = async (ms: number) => void (await jest.advanceTimersByTimeAsync(ms));
  return {
    repo,
    pipeline,
    advance,
    appState: (state: AppStateStatus) => act(async () => onChange(state)),
    mount: () => render(<Probe repo={repo} pipeline={pipeline} />),
  };
}

describe('useServerCheckKick', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('kicks on a steady beat while the app is in the foreground and a row is on_server', async () => {
    const t = setup();
    await addRow(t.repo, 'on_server');
    await t.mount();
    await t.advance(0);

    await t.advance(3000);

    expect(t.pipeline.kicks).toBe(3);
  });

  it('does not kick with no on_server row, and starts when one appears', async () => {
    const t = setup();
    await addRow(t.repo, 'uploaded');
    await t.mount();
    await t.advance(5000);
    expect(t.pipeline.kicks).toBe(0);

    await act(async () => addRow(t.repo, 'on_server', 'e2'));
    await t.advance(2000);

    expect(t.pipeline.kicks).toBe(2);
  });

  it('waits for checkAfter before it kicks', async () => {
    const t = setup();
    await addRow(t.repo, 'on_server');
    const [row] = await t.repo.list();
    await t.repo.update(row.id, {
      server: { state: 'running', progressPct: 10, checkAfter: Date.now() + 3500 },
    });
    await t.mount();

    await t.advance(3000);
    expect(t.pipeline.kicks).toBe(0);

    await t.advance(1000);
    expect(t.pipeline.kicks).toBe(1);
  });

  it('does not kick in the background, and kicks again on return', async () => {
    const t = setup('background');
    await addRow(t.repo, 'on_server');
    await t.mount();
    await t.advance(5000);
    expect(t.pipeline.kicks).toBe(0);

    await t.appState('active');
    await t.advance(2000);
    expect(t.pipeline.kicks).toBe(2);

    await t.appState('background');
    await t.advance(5000);
    expect(t.pipeline.kicks).toBe(2);
  });

  it('stops kicking when the screen unmounts', async () => {
    const t = setup();
    await addRow(t.repo, 'on_server');
    const view = await t.mount();
    await t.advance(1000);
    await view.unmount();

    await t.advance(5000);

    expect(t.pipeline.kicks).toBe(1);
  });
});
