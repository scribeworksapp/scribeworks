import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { ServicesProvider } from '../../services/ServicesProvider';
import { FinishingSteps } from './FinishingSteps';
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

jest.mock('expo-router', () => ({ useLocalSearchParams: jest.fn(() => ({})) }));
jest.mock('./FinishingSteps', () => ({ FinishingSteps: jest.fn(() => null) }));

const options = () => new Response('{"google":true}', { status: 200 });
const optionsUrl = 'https://scribe.example/api/app/auth/options';
const exchangeUrl = 'https://scribe.example/api/app/auth/device-sessions/exchange';
const returnWith = (extra: (state: string | null) => string) =>
  jest.mocked(WebBrowser.openAuthSessionAsync).mockImplementationOnce(async (url) => ({
    type: 'success',
    url: `scribeworks://signed-in?${extra(new URL(url).searchParams.get('state'))}`,
  }));
const iss = encodeURIComponent('https://scribe.example');

async function signInTo(server = 'scribe.example') {
  await fireEvent.changeText(screen.getByTestId(signInTestIds.server), server);
  await fireEvent.press(screen.getByTestId(signInTestIds.signIn));
}

describe('sign-in', () => {
  beforeEach(() => {
    jest.mocked(useLocalSearchParams).mockReturnValue({});
    jest.mocked(WebBrowser.openAuthSessionAsync).mockClear();
    jest.mocked(FinishingSteps).mockClear();
  });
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
      .mockResolvedValueOnce(options())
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
    expect(fetchSpy.mock.calls[0][0]).toBe('https://scribe.example/api/app/auth/options');
    expect(fetchSpy.mock.calls[1][0]).toBe(exchangeUrl);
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

  it('says Sign in on the button', async () => {
    await render(<SignInScreen />);

    expect(screen.getByTestId(signInTestIds.signIn)).toHaveTextContent(/^Sign in$/);
  });

  it('S12: an address that is not a ScribeWorks server never opens the browser', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('<html></html>'));

    await render(<SignInScreen />);
    await signInTo();

    expect(await screen.findByTestId(signInTestIds.error)).toHaveTextContent(
      "scribe.example didn't answer as a ScribeWorks server. Check the address.",
    );
    expect(WebBrowser.openAuthSessionAsync).not.toHaveBeenCalled();
  });

  it('S9: cancelling is a quiet note, not an error', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(options());
    jest
      .mocked(WebBrowser.openAuthSessionAsync)
      .mockResolvedValueOnce({ type: 'cancel' as WebBrowser.WebBrowserResult['type'] });

    await render(<SignInScreen />);
    await signInTo();

    expect(await screen.findByText('Sign-in cancelled')).toBeOnTheScreen();
    expect(screen.queryByTestId(signInTestIds.error)).toBeNull();
  });

  it('S10: an expired or reused code shows P12 and keeps the address', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(options())
      .mockResolvedValue(new Response('{"error":"sign_in_expired"}', { status: 400 }));
    returnWith((state) => `code=c0de&state=${state}&iss=${iss}`);

    await render(<SignInScreen />);
    await signInTo();

    expect(await screen.findByTestId(signInTestIds.error)).toHaveTextContent(
      'Sign-in expired. The sign-in link only lasts a few minutes. Start again. Nothing was saved on this phone.',
    );
    expect(screen.getByTestId(signInTestIds.server).props.value).toBe('scribe.example');
    expect(screen.getByTestId(signInTestIds.signIn)).toHaveTextContent(/^Sign in again$/);
  });

  it('S11: a reply from another issuer is ignored and the verifier is never sent', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(options());
    returnWith(
      (state) => `code=c0de&state=${state}&iss=${encodeURIComponent('https://evil.example')}`,
    );

    await render(<SignInScreen />);
    await signInTo();

    expect(await screen.findByTestId(signInTestIds.error)).toHaveTextContent(
      "That reply didn't come from scribe.example, so it was ignored.",
    );
    expect(fetchSpy.mock.calls.map((call) => call[0])).toEqual([optionsUrl]);
  });

  it('S11: a reply with another state is ignored too', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(options());
    returnWith(() => `code=c0de&state=other&iss=${iss}`);

    await render(<SignInScreen />);
    await signInTo();

    expect(await screen.findByTestId(signInTestIds.error)).toBeOnTheScreen();
    expect(fetchSpy.mock.calls.map((call) => call[0])).toEqual([optionsUrl]);
  });

  it('S13: ?notice=signed_out says the phone was signed out on the web', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ notice: 'signed_out' });

    await render(<SignInScreen />);

    expect(screen.getByText('This phone was signed out on the web.')).toBeOnTheScreen();
  });

  it('drives FinishingSteps through to ready', async () => {
    const session = createFakeSessionStore();
    let finish: (response: Response) => void = () => undefined;
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(options())
      .mockReturnValue(new Promise<Response>((resolve) => (finish = resolve)));
    returnWith((state) => `code=c0de&state=${state}&iss=${iss}`);

    await render(
      <ServicesProvider overrides={{ session }}>
        <SignInScreen />
      </ServicesProvider>,
    );
    await signInTo();

    await waitFor(() =>
      expect(FinishingSteps).toHaveBeenLastCalledWith(
        {
          server: 'done',
          signedIn: 'done',
          phoneKey: 'running',
          ready: 'waiting',
          host: 'scribe.example',
        },
        undefined,
      ),
    );
    finish(new Response(JSON.stringify(golden), { status: 201 }));
    await waitFor(() =>
      expect(FinishingSteps).toHaveBeenLastCalledWith(
        {
          server: 'done',
          signedIn: 'done',
          phoneKey: 'done',
          ready: 'done',
          host: 'scribe.example',
          name: 'Sam',
          email: 'sam@example.com',
        },
        undefined,
      ),
    );
    await waitFor(() => expect(session.get()).not.toBeNull());
  });

  it('a pending person ends on the approval message', async () => {
    const session = createFakeSessionStore();
    const pending = { ...golden, me: { ...golden.me, state: 'pending' } };
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(options())
      .mockResolvedValue(new Response(JSON.stringify(pending), { status: 201 }));
    returnWith((state) => `code=c0de&state=${state}&iss=${iss}`);

    await render(
      <ServicesProvider overrides={{ session }}>
        <SignInScreen />
      </ServicesProvider>,
    );
    await signInTo();

    expect(await screen.findByTestId(signInTestIds.pending)).toHaveTextContent(
      "An admin hasn't approved this account yet. Nothing uploads until they do.",
    );
    expect(session.get()?.me.state).toBe('pending');
  });
});
