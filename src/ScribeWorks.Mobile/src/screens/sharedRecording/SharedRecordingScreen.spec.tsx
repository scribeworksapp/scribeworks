import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Share } from 'react-native';
import { useAudioPlayer } from 'expo-audio';
import { createFakeRecordingsApi } from '../../core/upload/fakeUpload';
import { ApiFailure, type RecordingsApi } from '../../core/upload/RecordingsApi';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { ServicesProvider } from '../../services/ServicesProvider';
import { SharedRecordingScreen } from './SharedRecordingScreen';

const mockBack = jest.fn();
let mockId = 'shared-1';
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack }),
  useLocalSearchParams: () => ({ id: mockId }),
}));

const session = createFakeSessionStore({
  serverUrl: 'https://scribe.example.com',
  secret: 'swd_secret',
  deviceId: 'd1',
  me: { signedIn: true, state: 'approved' } as never,
});

async function setup(api: RecordingsApi = createFakeRecordingsApi()) {
  await render(
    <ServicesProvider overrides={{ api, session }}>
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
      uri: 'https://scribe.example.com/api/app/recordings/shared-1/audio',
      headers: { Authorization: 'Bearer fake-secret' },
    });
  });

  it('offers only Share transcript', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await setup();
    await screen.findByText('Okay, let us start.');
    // Every button on the screen: Play, the transcript line and Share transcript, nothing else.
    const names = screen.getAllByRole('button').map(
      (b) =>
        b.props.accessibilityLabel ??
        within(b)
          .queryAllByText(/./)
          .map((t) => t.props.children)
          .join(' '),
    );
    expect(names).toEqual(['Play', 'Share transcript', '00:00:00 Okay, let us start.']);
    await fireEvent.press(screen.getByText('Share transcript'));
    expect(share).toHaveBeenCalledWith({ message: 'Voice note.m4a\n\nOkay, let us start.' });
  });

  it('tap a later line seeks to its start', async () => {
    const real = createFakeRecordingsApi();
    const api: RecordingsApi = {
      ...real,
      getRecording: async (id) => {
        const page = await real.getRecording(id);
        return {
          ...page,
          segments: [
            ...page.segments,
            {
              index: 1,
              startMs: 12_500,
              endMs: 15_000,
              timeLabel: '00:00:12',
              text: 'Second line',
              speakerId: null,
            },
          ],
        };
      },
    };
    await setup(api);
    await screen.findByText('Second line');
    await fireEvent.press(screen.getByTestId('segment-1'));
    expect(jest.mocked(useAudioPlayer).mock.results.at(-1)?.value.seekTo).toHaveBeenCalledWith(
      12.5,
    );
  });

  it('a refused session is re-checked', async () => {
    const api = createFakeRecordingsApi();
    api.getRecording = async () => {
      throw new ApiFailure('unauthorized', 401);
    };
    const me = jest.spyOn(api, 'me');
    await setup(api);
    await waitFor(() => expect(me).toHaveBeenCalled());
  });

  it('a 404 says access is gone, with Back', async () => {
    mockId = 'gone';
    await setup();
    expect(
      await screen.findByText("You don't have access to this recording any more."),
    ).toBeOnTheScreen();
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
    expect(
      await screen.findByText("You're offline. Connect to the internet and try again."),
    ).toBeOnTheScreen();
    offline = false;
    await fireEvent.press(screen.getByText('Try again'));
    expect(await screen.findByText('Okay, let us start.')).toBeOnTheScreen();
  });
});
