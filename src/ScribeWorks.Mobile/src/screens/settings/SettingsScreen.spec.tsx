import { render, screen } from '@testing-library/react-native';
import { ToastProvider } from '../../theme';
import { createFakeAgentsApi, fakeUnusedAgentsPage } from '../../agents/fakeAgentsApi';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { withSessionAuth } from '../../testing/withSessionAuth';
import { ServicesProvider } from '../../services/ServicesProvider';
import { SettingsScreen } from './SettingsScreen';

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
  useIsFocused: () => true,
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual('react').useEffect(effect, [effect]),
}));

describe('SettingsScreen', () => {
  it('ShouldRenderTheAiOnYourServerSection', async () => {
    await render(
      <ToastProvider>
        <ServicesProvider overrides={{}}>
          <SettingsScreen />
        </ServicesProvider>
      </ToastProvider>,
    );

    expect(screen.getByTestId('ai-server-section')).toBeOnTheScreen();
  });

  it("SettingsScreen: groups keep today's order", async () => {
    const session = createFakeSessionStore({
      serverUrl: 'https://scribe.example',
      secret: 'swd_x',
      deviceId: 'd1',
      me: {
        signedIn: true,
        name: 'Sam',
        email: 'sam@example.com',
        photoUrl: null,
        state: 'approved',
        isAdmin: false,
      },
    });
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 404 }));
    await render(
      <ToastProvider>
        <ServicesProvider
          overrides={withSessionAuth(session, {
            agents: createFakeAgentsApi(fakeUnusedAgentsPage),
          })}
        >
          <SettingsScreen />
        </ServicesProvider>
      </ToastProvider>,
    );

    const ids = [
      'section-settings-account',
      'section-settings-agents',
      'section-settings-transcription',
      'ai-server-section',
      'section-settings-upload',
      'section-settings-recording',
      'section-settings-integrations',
    ];
    await screen.findByTestId('section-settings-agents');
    const tree = JSON.stringify(screen.toJSON());
    const found = ids.filter((id) => tree.includes(`"testID":"${id}"`));
    expect(found).toEqual(ids);
    const positions = found.map((id) => tree.indexOf(`"testID":"${id}"`));
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    const headings = ['SERVER', 'TRANSCRIPTION', 'UPLOAD', 'INTEGRATIONS'].map((h) =>
      screen.getByRole('header', { name: h }),
    );
    expect(headings).toHaveLength(4);
  });
});
