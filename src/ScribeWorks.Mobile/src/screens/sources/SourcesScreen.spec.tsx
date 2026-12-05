import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createFakeRecordingsRepo } from '../../core/recordings/fakeRecordingsRepo';
import { createFakePipeline } from '../../core/pipeline/fakePipeline';
import { createSources } from '../../services/sources';
import { ServicesProvider } from '../../services/ServicesProvider';
import { createFakeFilePorts } from '../../sources/file/fakeFilePorts';
import { SourcesScreen } from './SourcesScreen';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));

let mockFiles: ReturnType<typeof createFakeFilePorts>;
jest.mock('../../sources/file/expoFilePorts', () => ({
  createExpoFilePorts: () => mockFiles.ports,
}));

async function renderSources() {
  const repo = createFakeRecordingsRepo();
  await render(
    <ServicesProvider
      overrides={{ repo, sources: createSources(), pipeline: createFakePipeline() }}
    >
      <SourcesScreen />
    </ServicesProvider>,
  );
  return repo;
}

describe('sources', () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockFiles = createFakeFilePorts({
      'content://memo': { data: Uint8Array.from([1, 2, 3, 4]), durationMs: 61000 },
    });
  });

  it('lists mic, file and Plaud', async () => {
    await renderSources();

    expect(screen.getByText('Phone microphone')).toBeOnTheScreen();
    expect(screen.getByText('Audio file')).toBeOnTheScreen();
    expect(screen.getByText('Plaud recorder')).toBeOnTheScreen();
    expect(screen.getByText('More sources later')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('source-mic'));
    await fireEvent.press(screen.getByTestId('source-plaud'));
    expect(mockPush.mock.calls).toEqual([['/record'], ['/plaud/connect']]);
  });

  it('picker import adds a file recording', async () => {
    const repo = await renderSources();
    mockFiles.pickNext({ uri: 'content://memo', name: 'memo.m4a', mimeType: 'audio/mp4' });

    await fireEvent.press(screen.getByTestId('source-file'));

    await waitFor(async () => expect(await repo.list()).toHaveLength(1));
    const [recording] = await repo.list();
    expect(recording).toMatchObject({
      sourceKind: 'file',
      sourceName: 'File',
      durationMs: 61000,
      stage: 'queued',
    });
    expect(recording.title).toMatch(/^File · 2 Dec \d{2}:\d{2}$/);
    expect(mockPush).toHaveBeenCalledWith('/');
  });

  it('picker import of a non-audio file explains', async () => {
    const repo = await renderSources();
    mockFiles.pickNext({ uri: 'content://memo', name: 'notes.pdf', mimeType: 'application/pdf' });

    await fireEvent.press(screen.getByTestId('source-file'));

    expect(await screen.findByText('notes.pdf is not an audio file.')).toBeOnTheScreen();
    expect(await repo.list()).toHaveLength(0);
  });
});
