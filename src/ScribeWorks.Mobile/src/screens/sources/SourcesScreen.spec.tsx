import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createFakeRecordingsRepo } from '../../core/recordings/fakeRecordingsRepo';
import { createFakePipeline } from '../../core/pipeline/fakePipeline';
import { createFakeDeviceSources } from '../../core/sources/fakeDeviceSources';
import { createSources } from '../../services/sources';
import { ServicesProvider } from '../../services/ServicesProvider';
import { IMPORT_REJECTED_MESSAGE } from '../../sources/file/acceptImport';
import { createFakeFilePorts } from '../../sources/file/fakeFilePorts';
import { size } from '../../theme';
import { SourcesScreen } from './SourcesScreen';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));

let mockFiles: ReturnType<typeof createFakeFilePorts>;
jest.mock('../../sources/file/expoFilePorts', () => ({
  createExpoFilePorts: () => mockFiles.ports,
}));

async function renderSources(deviceSources = createFakeDeviceSources()) {
  const repo = createFakeRecordingsRepo();
  await render(
    <ServicesProvider
      overrides={{ repo, sources: createSources(), pipeline: createFakePipeline(), deviceSources }}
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

  it('splits Connected from Add a source', async () => {
    await renderSources();

    expect(screen.getByText('CONNECTED')).toBeOnTheScreen();
    expect(screen.getByText('ADD A SOURCE')).toBeOnTheScreen();
    expect(screen.getByText('Phone microphone')).toBeOnTheScreen();
    expect(screen.getByText('Files and Share')).toBeOnTheScreen();
    expect(screen.getByText('Bluetooth voice recorder')).toBeOnTheScreen();
    expect(screen.getByText('Other recorders')).toBeOnTheScreen();
    expect(screen.queryByText(/plaud/i)).toBeNull();
    expect(screen.getByText('Watched folder')).toBeOnTheScreen();
    expect(screen.getByText('Cloud accounts')).toBeOnTheScreen();
    expect(screen.getAllByText('Later')).toHaveLength(3);

    await fireEvent.press(screen.getByTestId('source-mic'));
    await fireEvent.press(screen.getByTestId('source-plaud'));
    expect(mockPush.mock.calls).toEqual([['/record'], ['/plaud/connect']]);
  });

  it('SourcesScreen: rows use the list row sizes', async () => {
    await renderSources();

    // Two lines (a title and a detail) are at least 58 dp, one line is 48 dp; a Later row is the same size, muted.
    expect(screen.getByTestId('source-mic')).toHaveStyle({ minHeight: size.listRow2 });
    expect(screen.getByTestId('source-file')).toHaveStyle({ minHeight: size.listRow2 });
    expect(screen.getByTestId('source-later-recorders')).toHaveStyle({ minHeight: size.listRow2 });
    expect(screen.getByTestId('source-later-cloud')).toHaveStyle({ height: size.listRow1 });
  });

  it('shows a newly paired recorder under Connected without reopening', async () => {
    const deviceSources = createFakeDeviceSources();
    await renderSources(deviceSources);
    expect(screen.queryByText('Voice recorder')).not.toBeOnTheScreen();

    await act(async () => {
      deviceSources.add({
        sourceKind: 'plaud',
        id: 'p1',
        name: 'Voice recorder',
        protocolVersion: 20,
      });
    });

    expect(screen.getByText('Voice recorder')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('device-p1'));
    expect(mockPush).toHaveBeenCalledWith('/plaud/p1');
  });

  it('drops a forgotten recorder', async () => {
    const deviceSources = createFakeDeviceSources();
    const device = deviceSources.add({ sourceKind: 'plaud', id: 'p1', name: 'Voice recorder' });
    await renderSources(deviceSources);
    expect(screen.getByText('Voice recorder')).toBeOnTheScreen();

    await act(async () => device.forget());

    expect(screen.queryByText('Voice recorder')).not.toBeOnTheScreen();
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
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/recording/[id]',
      params: { id: recording.id },
    });
  });

  it('picking a file already added opens the existing recording with the notice', async () => {
    const repo = await renderSources();
    const file = { uri: 'content://memo', name: 'memo.m4a', mimeType: 'audio/mp4' };
    mockFiles.pickNext(file);
    await fireEvent.press(screen.getByTestId('source-file'));
    await waitFor(async () => expect(await repo.list()).toHaveLength(1));
    const [first] = await repo.list();
    mockPush.mockClear();

    mockFiles.pickNext(file);
    await fireEvent.press(screen.getByTestId('source-file'));

    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith({
        pathname: '/recording/[id]',
        params: { id: first.id, notice: 'already-added' },
      }),
    );
    expect(await repo.list()).toHaveLength(1);
  });

  it('picker import of an octet-stream .opus goes by its extension', async () => {
    const repo = await renderSources();
    mockFiles.pickNext({
      uri: 'content://memo',
      name: 'voice.opus',
      mimeType: 'application/octet-stream',
    });

    await fireEvent.press(screen.getByTestId('source-file'));

    await waitFor(async () => expect(await repo.list()).toHaveLength(1));
  });

  it('picker import of a non-audio file explains and imports nothing', async () => {
    const repo = await renderSources();
    mockFiles.pickNext({ uri: 'content://memo', name: 'notes.pdf', mimeType: 'application/pdf' });

    await fireEvent.press(screen.getByTestId('source-file'));

    expect(await screen.findByText(IMPORT_REJECTED_MESSAGE)).toBeOnTheScreen();
    expect(await repo.list()).toHaveLength(0);
  });
});
