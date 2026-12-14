import { fireEvent, render, screen } from '@testing-library/react-native';
import { createFakeVoiceProfileApi } from '../../core/voice/fakeVoiceProfileApi';
import type { VoiceProfilePage } from '../../core/voice/types';
import { ServicesProvider } from '../../services/ServicesProvider';
import { golden } from '../../upload/goldenShape';
import { VoiceProfileRow } from './VoiceProfileRow';

const mockPush = jest.fn();

beforeEach(() => mockPush.mockClear());

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
}));

function page(file: string) {
  return golden(`voice-profiles/${file}`) as VoiceProfilePage;
}

describe('VoiceProfileRow', () => {
  it.each([
    ['voice-profile-page-ready.json', 'On'],
    ['voice-profile-page-none.json', 'Not set up'],
    ['voice-profile-page-off.json', 'Off on this server'],
    ['voice-profile-page-needs-consent.json', 'Sign again'],
    ['voice-profile-page-needs-remake.json', 'Make it again'],
  ])(
    'shows On, Not set up, Off on this server, Sign again and Make it again by state (%s)',
    async (file, value) => {
      const voiceProfile = createFakeVoiceProfileApi({ pageResult: page(file) });
      await render(
        <ServicesProvider overrides={{ voiceProfile }}>
          <VoiceProfileRow />
        </ServicesProvider>,
      );

      expect(await screen.findByText(value)).toBeOnTheScreen();
      expect(screen.getByText('Voice profile')).toBeOnTheScreen();
      expect(screen.getByText('Labels you as You in your recordings')).toBeOnTheScreen();
      expect(screen.queryByText('New')).not.toBeOnTheScreen();
    },
  );

  it('VoiceProfileRow shows no value for an unknown state', async () => {
    const voiceProfile = createFakeVoiceProfileApi({
      pageResult: { ...page('voice-profile-page-ready.json'), state: 'unknown' },
    });
    await render(
      <ServicesProvider overrides={{ voiceProfile }}>
        <VoiceProfileRow />
      </ServicesProvider>,
    );

    expect(await screen.findByTestId('voice-profile-row')).toBeOnTheScreen();
    expect(screen.queryByText('On')).not.toBeOnTheScreen();
    expect(screen.queryByText('Not set up')).not.toBeOnTheScreen();
  });

  it('opens /voice-profile on tap', async () => {
    const voiceProfile = createFakeVoiceProfileApi({
      pageResult: page('voice-profile-page-ready.json'),
    });
    await render(
      <ServicesProvider overrides={{ voiceProfile }}>
        <VoiceProfileRow />
      </ServicesProvider>,
    );
    await screen.findByText('On');

    await fireEvent.press(screen.getByTestId('voice-profile-row'));

    expect(mockPush).toHaveBeenCalledWith('/voice-profile');
  });

  it('shows no value after a failed load and still opens', async () => {
    const voiceProfile = createFakeVoiceProfileApi();
    voiceProfile.failNext('page', 'offline');
    await render(
      <ServicesProvider overrides={{ voiceProfile }}>
        <VoiceProfileRow />
      </ServicesProvider>,
    );

    await fireEvent.press(await screen.findByTestId('voice-profile-row'));

    expect(screen.queryByText('Not set up')).not.toBeOnTheScreen();
    expect(screen.queryByText('On')).not.toBeOnTheScreen();
    expect(mockPush).toHaveBeenCalledWith('/voice-profile');
  });
});
