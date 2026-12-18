import { act, render, screen } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { createFakeRecordingsRepo } from '../core/recordings/fakeRecordingsRepo';
import type { NewRecording, RecordingsRepo } from '../core/recordings/RecordingsRepo';
import { ServicesProvider } from '../services/ServicesProvider';
import { ToastProvider } from '../theme/Toast';
import { RecordingsScreen } from './home/RecordingsScreen';
import { RecordingScreen } from './recording/RecordingScreen';

let mockId = '';
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({ id: mockId }),
  useIsFocused: () => true,
  useFocusEffect: () => undefined,
  Stack: { Screen: () => null },
}));

const mockPillRenders = jest.fn();
jest.mock('../theme/StatePill', () => {
  const actual = jest.requireActual('../theme/StatePill');
  return {
    ...actual,
    StatePill: (props: object) => {
      mockPillRenders();
      return actual.StatePill(props);
    },
  };
});

const recording: NewRecording = {
  sourceKind: 'mic',
  sourceName: 'Phone',
  externalId: 'e1',
  title: 'Weekly sync',
  recordedAt: '2026-12-14T11:02:00+07:00',
  durationMs: 2_325_000,
  audioUri: 'file:///a.m4a',
  mimeType: 'audio/mp4',
  stage: 'transcribed',
};

const realState = AppState.currentState;
let listeners: ((state: AppStateStatus) => void)[] = [];

async function appState(state: AppStateStatus) {
  AppState.currentState = state;
  await act(async () => [...listeners].forEach((listener) => listener(state)));
}

beforeEach(() => {
  listeners = [];
  AppState.currentState = 'active';
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    listeners.push(listener as (state: AppStateStatus) => void);
    return { remove: () => void (listeners = listeners.filter((l) => l !== listener)) } as never;
  });
});
afterEach(() => {
  jest.restoreAllMocks();
  AppState.currentState = realState;
});

// What one sync window does to a recording the server refuses.
async function refusedWindow(repo: RecordingsRepo, id: string) {
  await act(async () => void (await repo.update(id, { stage: 'transcribed', error: undefined })));
  await act(async () => void (await repo.update(id, { stage: 'uploading' })));
  await act(
    async () =>
      void (await repo.update(id, {
        stage: 'failed',
        error: { stage: 'upload', message: 'The server refused it.' },
      })),
  );
}

describe.each([
  ['the list', () => <RecordingsScreen />],
  ['the recording page', () => <RecordingScreen />],
])('%s in the background', (_name, page) => {
  async function open() {
    const repo = createFakeRecordingsRepo();
    const { recording: row } = await repo.add(recording);
    mockId = row.id;
    const view = await render(
      <ServicesProvider overrides={{ repo }}>
        <ToastProvider>{page()}</ToastProvider>
      </ServicesProvider>,
    );
    expect((await screen.findAllByText('Transcribed')).length).toBeGreaterThan(0);
    mockPillRenders.mockClear();
    return { repo, id: row.id, view };
  }

  it('draws nothing for the sync windows, and the newest state once on return', async () => {
    const { repo, id } = await open();
    await appState('background');

    for (let i = 0; i < 3; i++) await refusedWindow(repo, id);
    expect(mockPillRenders).not.toHaveBeenCalled();

    await appState('active');
    expect((await screen.findAllByText('Upload failed')).length).toBeGreaterThan(0);
  });

  it('draws each change while the app is on screen', async () => {
    const { repo, id } = await open();
    await refusedWindow(repo, id);
    expect((await screen.findAllByText('Upload failed')).length).toBeGreaterThan(0);
  });

  it('stops listening when it closes', async () => {
    const { view } = await open();
    await view.unmount();
    expect(listeners).toHaveLength(0);
  });
});
