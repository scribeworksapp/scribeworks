import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useShareIntentContext } from 'expo-share-intent';
import { getShareReferrer } from '../../../modules/share-referrer';
import { createFakePipeline } from '../../core/pipeline/fakePipeline';
import { createFakeRecordingsRepo } from '../../core/recordings/fakeRecordingsRepo';
import { ServicesProvider } from '../../services/ServicesProvider';
import { createFakeFilePorts } from '../../sources/file/fakeFilePorts';
import { SharedScreen } from './SharedScreen';

const mockReplace = jest.fn();
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace, push: mockPush }),
  Stack: {
    // The nav bar: the screen's title and what it puts at the right.
    Screen: ({ options }: { options?: { title?: string; headerRight?: () => unknown } }) => {
      const { Text, View } = jest.requireActual('react-native');
      return (
        <View testID="nav-bar">
          <Text testID="nav-title">{options?.title}</Text>
          {options?.headerRight?.() as never}
        </View>
      );
    },
  },
}));

let mockFiles: ReturnType<typeof createFakeFilePorts>;
jest.mock('../../sources/file/expoFilePorts', () => ({
  createExpoFilePorts: () => mockFiles.ports,
}));

const resetShareIntent = jest.fn();

function share(path: string, fileName = 'memo.m4a', mimeType = 'audio/mp4') {
  jest.mocked(useShareIntentContext).mockReturnValue({
    isReady: true,
    hasShareIntent: true,
    shareIntent: {
      files: [{ path, fileName, mimeType, size: 4, width: null, height: null, duration: null }],
      text: null,
      webUrl: null,
      type: 'file',
    },
    resetShareIntent,
    error: null,
  });
}

async function renderShared(repo = createFakeRecordingsRepo()) {
  const pipeline = createFakePipeline();
  await render(
    <ServicesProvider overrides={{ repo, pipeline }}>
      <SharedScreen />
    </ServicesProvider>,
  );
  return { repo, pipeline };
}

describe('shared', () => {
  beforeEach(() => {
    mockReplace.mockClear();
    mockPush.mockClear();
    resetShareIntent.mockClear();
    mockFiles = createFakeFilePorts({
      'content://memo': { data: Uint8Array.from([1, 2, 3, 4]), durationMs: 61000 },
      'content://bad': { data: Uint8Array.from([1]), durationMs: 0 },
    });
  });

  it('add creates a file recording', async () => {
    share('content://memo');
    const { repo, pipeline } = await renderShared();
    expect(await screen.findByText('1:01')).toBeOnTheScreen();
    expect(screen.getByTestId('shared-title').props.value).toMatch(/^File · 2 Dec \d{2}:\d{2}$/);

    await fireEvent.press(screen.getByText('Add and transcribe'));

    await waitFor(async () => expect(await repo.list()).toHaveLength(1));
    expect((await repo.list())[0]).toMatchObject({ sourceKind: 'file', sourceName: 'File' });
    expect(pipeline.kicks).toBe(1);
    const [created] = await repo.list();
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/recording/[id]',
      params: { id: created.id },
    });
  });

  it('shows the shared file name and the Recorded field', async () => {
    share('content://memo', 'PTT-20261202-WA0007.opus');
    await renderShared();

    expect(await screen.findByText('PTT-20261202-WA0007.opus')).toBeOnTheScreen();
    expect(screen.getByText('Recorded')).toBeOnTheScreen();
    expect(screen.getByTestId('shared-recorded').props.children).toMatch(
      /^\d{1,2} [A-Z][a-z]{2} \d{4}, \d{2}:\d{2}$/,
    );
    expect(screen.getByText('from the file')).toBeOnTheScreen();
  });

  it('names the app that shared the file', async () => {
    jest.mocked(getShareReferrer).mockResolvedValueOnce({
      packageName: 'com.whatsapp',
      appLabel: 'WhatsApp',
    });
    share('content://memo');
    await renderShared();

    expect(
      await screen.findByText(/^from WhatsApp · \d{1,2} [A-Z][a-z]{2} \d{4}, \d{2}:\d{2}$/),
    ).toBeOnTheScreen();
  });

  it('hides the from line when the OS does not say', async () => {
    share('content://memo');
    await renderShared();

    await screen.findByText('1:01');
    expect(screen.queryByText(/ · /)).toBeNull();
  });

  it('SharedScreen: Add is busy and ignores a second tap', async () => {
    share('content://memo');
    const repo = createFakeRecordingsRepo();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const add = repo.add.bind(repo);
    repo.add = async (...args) => {
      await gate;
      return add(...args);
    };
    const { pipeline } = await renderShared(repo);
    await screen.findByText('Add and transcribe');

    await fireEvent.press(screen.getByRole('button', { name: 'Add and transcribe' }));
    expect(await screen.findByRole('button', { name: 'Adding' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Adding' }));
    release();

    await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));
    expect(await repo.list()).toHaveLength(1);
    expect(pipeline.kicks).toBe(1);
  });

  it('same file twice opens existing', async () => {
    share('content://memo');
    const repo = createFakeRecordingsRepo();
    await renderShared(repo);
    await fireEvent.press(await screen.findByText('Add and transcribe'));
    await waitFor(() => expect(mockPush).toHaveBeenCalled());
    const [first] = await repo.list();
    mockReplace.mockClear();
    mockPush.mockClear();

    await renderShared(repo);
    await fireEvent.press(await screen.findByText('Add and transcribe'));

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith({
        pathname: '/recording/[id]',
        params: { id: first.id, notice: 'already-added' },
      }),
    );
    expect(await repo.list()).toHaveLength(1);
    expect(mockFiles.removed).toHaveLength(1);
  });

  it('cancel discards the copy', async () => {
    share('content://memo');
    const { repo } = await renderShared();
    await screen.findByText('Add and transcribe');

    await fireEvent.press(screen.getByText('Cancel'));

    await waitFor(() => expect(mockFiles.removed).toEqual(['file:///imports/1']));
    expect(await repo.list()).toHaveLength(0);
    expect(resetShareIntent).toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledWith('/');
  });

  it('unreadable file explains', async () => {
    share('content://bad', 'bad.mp3', 'audio/mpeg');
    await renderShared();

    expect(await screen.findByText('bad.mp3 could not be read as audio.')).toBeOnTheScreen();
    expect(screen.queryByText('Add and transcribe')).toBeNull();
  });
});
