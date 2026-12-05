import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as WebBrowser from 'expo-web-browser';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { ServicesProvider } from '../../services/ServicesProvider';
import { SELF_HOST_URL, SignInScreen } from './SignInScreen';
import { signInTestIds } from './testIds';

const golden = {
  session: { id: 'd1', deviceName: 'Pixel 9', signedInLabel: '', lastUsedLabel: '', current: true },
  secret: 'swd_secret',
  me: {
    signedIn: true,
    name: 'Sam',
    email: 'sam@example.com',
    photoUrl: null,
    state: 'approved',
    isAdmin: false,
  },
};

describe('sign-in', () => {
  afterEach(() => jest.restoreAllMocks());

  it('typed server then browser handoff signs in', async () => {
    const session = createFakeSessionStore();
    jest.mocked(WebBrowser.openAuthSessionAsync).mockImplementationOnce(async (url) => {
      const state = new URL(url).searchParams.get('state');
      return {
        type: 'success',
        url: `scribeworks://signed-in?code=c0de&state=${state}&iss=${encodeURIComponent('https://scribe.example')}`,
      };
    });
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify(golden), { status: 201 }));

    await render(
      <ServicesProvider overrides={{ session }}>
        <SignInScreen />
      </ServicesProvider>,
    );
    await fireEvent.changeText(screen.getByTestId(signInTestIds.server), 'scribe.example');
    await fireEvent.press(screen.getByTestId(signInTestIds.signIn));

    await waitFor(() => expect(session.get()?.secret).toBe('swd_secret'));
    expect(session.get()?.serverUrl).toBe('https://scribe.example');
    expect(fetchSpy.mock.calls[0][0]).toBe(
      'https://scribe.example/api/auth/device-sessions/exchange',
    );
    expect(jest.mocked(WebBrowser.openAuthSessionAsync).mock.calls[0][0]).toMatch(
      /^https:\/\/scribe\.example\/device-sign-in\?/,
    );
  });

  it('refuses plain http to a public host', async () => {
    await render(<SignInScreen />);
    await fireEvent.changeText(screen.getByTestId(signInTestIds.server), 'http://example.com');

    expect(screen.getByTestId(signInTestIds.httpRefused)).toBeOnTheScreen();
  });

  it('opens the self-hosting notes in the system browser', async () => {
    await render(<SignInScreen />);
    await fireEvent.press(screen.getByTestId(signInTestIds.selfHost));

    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(SELF_HOST_URL);
  });
});
