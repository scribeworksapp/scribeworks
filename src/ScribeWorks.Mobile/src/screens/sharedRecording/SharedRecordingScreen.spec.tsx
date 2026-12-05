import { fireEvent, render, screen } from '@testing-library/react-native';
import { Share } from 'react-native';
import { useAudioPlayer } from 'expo-audio';
import { createFakeRecordingsApi } from '../../core/upload/fakeUpload';
import { ApiFailure, type RecordingsApi } from '../../core/upload/RecordingsApi';
import { ServicesProvider } from '../../services/ServicesProvider';
import { NO_ACCESS_MESSAGE, OFFLINE_MESSAGE, SharedRecordingScreen } from './SharedRecordingScreen';

const mockBack = jest.fn();
let mockId = 'shared-1';
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack }),
  useLocalSearchParams: () => ({ id: mockId }),
}));

async function setup(api: RecordingsApi = createFakeRecordingsApi()) {
  await render(
    <ServicesProvider overrides={{ api }}>
      <SharedRecordingScreen />
    </ServicesProvider>,
  );
  return api;
}

describe('shared recording', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockId = 'shared-1';
  });

  it('shows the owner and the transcript', async () => {
    await setup();
    expect(await screen.findByText('Okay, let us start.')).toBeOnTheScreen();
    expect(screen.getByTestId('shared-owner')).toHaveTextContent('Mia Chen');
    expect(screen.getByText('Voice note.m4a')).toBeOnTheScreen();
  });

  it('streams the server audio with its bearer header', async () => {
    await setup();
    await screen.findByText('Okay, let us start.');
    expect(useAudioPlayer).toHaveBeenLastCalledWith({
      uri: 'https://scribe.example.com/api/recordings/shared-1/audio',
      headers: { Authorization: 'Bearer fake-secret' },
    });
  });

  it('offers only Share transcript', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await setup();
    await screen.findByText('Okay, let us start.');
    for (const label of ['Rename', 'Transcribe again', 'Delete', 'More']) {
      expect(screen.queryByText(label)).toBeNull();
      expect(screen.queryByLabelText(label)).toBeNull();
    }
    await fireEvent.press(screen.getByText('Share transcript'));
    expect(share).toHaveBeenCalledWith({ message: 'Voice note.m4a\n\nOkay, let us start.' });
  });

  it('tap a line seeks to it', async () => {
    await setup();
    await screen.findByText('Okay, let us start.');
    await fireEvent.press(screen.getByTestId('segment-0'));
    expect(jest.mocked(useAudioPlayer).mock.results.at(-1)?.value.seekTo).toHaveBeenCalledWith(0);
  });

  it('a 404 says access is gone, with Back', async () => {
    mockId = 'gone';
    await setup();
    expect(await screen.findByText(NO_ACCESS_MESSAGE)).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Back'));
    expect(mockBack).toHaveBeenCalled();
  });

  it('offline shows the message and Try again reloads', async () => {
    const real = createFakeRecordingsApi();
    let offline = true;
    const api: RecordingsApi = {
      ...real,
      getRecording: async (id) => {
        if (offline) throw new ApiFailure('offline');
        return real.getRecording(id);
      },
    };
    await setup(api);
    expect(await screen.findByText(OFFLINE_MESSAGE)).toBeOnTheScreen();
    offline = false;
    await fireEvent.press(screen.getByText('Try again'));
    expect(await screen.findByText('Okay, let us start.')).toBeOnTheScreen();
  });
});
