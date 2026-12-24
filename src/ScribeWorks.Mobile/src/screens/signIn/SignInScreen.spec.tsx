import { readFileSync } from 'node:fs';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';
import { Keyboard, ScrollView } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { SCRIBEWORKS_KEY_HEADER } from '../../auth/requestHeaders';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { EntraSignInError } from '../../signIn/entra/EntraSignIn';
import { createFakeEntraTokenStore } from '../../signIn/entra/fakeEntraTokenStore';
import { ServicesProvider } from '../../services/ServicesProvider';
import { fakeAppProxy } from '../../testing/fakeAppProxy';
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
const exchangeUrlFor = (origin: string) => `${origin}/api/app/auth/device-sessions/exchange`;
const returnWith = (extra: (state: string | null) => string) =>
  jest.mocked(WebBrowser.openAuthSessionAsync).mockImplementationOnce(async (url) => ({
    type: 'success',
    url: `scribeworks://signed-in?${extra(new URL(url).searchParams.get('state'))}`,
  }));
const iss = encodeURIComponent('https://scribe.example');
const appProxyServer = 'scribe.example.com';
const entraGolden = JSON.parse(
  readFileSync(
    new URL('../../../../contracts/device-sign-in/code-response-entra.json', import.meta.url),
    'utf8',
  ),
) as { openAppUrl: string };
const entraGoldenParams = new URLSearchParams(entraGolden.openAppUrl.split('?')[1] ?? '');
const goldenEntraConfig = {
  tenant: entraGoldenParams.get('entra_tenant') ?? '',
  clientId: entraGoldenParams.get('entra_client') ?? '',
  scope: entraGoldenParams.get('entra_scope') ?? '',
};
const mockEntraSignInResult = {
  accessToken: 'entra-access-token',
  refreshToken: 'entra-refresh',
  expiresAt: 9_000_000,
};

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
    // K7: both anonymous calls name the app's version.
    expect(fetchSpy.mock.calls[0][1]?.headers).toMatchObject({ 'X-App-Version': '0.0.0' });
    expect(fetchSpy.mock.calls[1][1]?.headers).toMatchObject({ 'X-App-Version': '0.0.0' });
    expect(jest.mocked(WebBrowser.openAuthSessionAsync).mock.calls[0][0]).toMatch(
      /^https:\/\/scribe\.example\/device-sign-in\?/,
    );
  });

  it('SignInScreen: Sign in is busy and ignores a second tap', async () => {
    let finish: (result: WebBrowser.WebBrowserAuthSessionResult) => void = () => {};
    jest
      .mocked(WebBrowser.openAuthSessionAsync)
      .mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(options());

    await render(<SignInScreen />);
    await fireEvent.changeText(screen.getByTestId(signInTestIds.server), 'scribe.example');
    await fireEvent.press(screen.getByTestId(signInTestIds.signIn));

    await waitFor(() => expect(screen.getByTestId(signInTestIds.signIn)).toBeBusy());
    await fireEvent.press(screen.getByTestId(signInTestIds.signIn));
    expect(WebBrowser.openAuthSessionAsync).toHaveBeenCalledTimes(1);

    await act(async () => finish({ type: 'cancel' } as WebBrowser.WebBrowserAuthSessionResult));
    await waitFor(() => expect(screen.getByTestId(signInTestIds.signIn)).not.toBeBusy());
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

  it('SignIn_WhenAppProxy_ShouldRunEntraLegAndStoreSession', async () => {
    const session = createFakeSessionStore();
    const entraBacking = {
      refreshToken: null as string | null,
      access: null as { accessToken: string; expiresAt: number } | null,
    };
    const entraTokens = createFakeEntraTokenStore(entraBacking);
    const entraSignIn = {
      signIn: jest.fn().mockResolvedValue(mockEntraSignInResult),
      refresh: jest.fn(),
    };
    const writeOrder: string[] = [];
    const baseTokens = entraTokens;
    const entraTokensTracked = {
      ...baseTokens,
      setRefreshToken: (token: string) => {
        writeOrder.push('refresh');
        baseTokens.setRefreshToken(token);
      },
      setAccess: (access: { accessToken: string; expiresAt: number }) => {
        writeOrder.push('access');
        baseTokens.setAccess(access);
      },
    };
    const baseSession = session;
    const sessionTracked = {
      ...baseSession,
      set: async (value: Parameters<typeof baseSession.set>[0]) => {
        writeOrder.push('session');
        await baseSession.set(value);
      },
    };
    const inner = jest
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(golden), { status: 201 }));
    jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(
        fakeAppProxy({ token: mockEntraSignInResult.accessToken, inner }) as typeof fetch,
      );
    jest.mocked(WebBrowser.openAuthSessionAsync).mockImplementationOnce(async (url) => {
      const state = new URL(url).searchParams.get('state');
      const params = new URLSearchParams(entraGolden.openAppUrl.split('?')[1] ?? '');
      if (state) params.set('state', state);
      return { type: 'success', url: `scribeworks://signed-in?${params.toString()}` };
    });

    await render(
      <ServicesProvider
        overrides={{ session: sessionTracked, entraSignIn, entraTokens: entraTokensTracked }}
      >
        <SignInScreen />
      </ServicesProvider>,
    );
    await signInTo(appProxyServer);

    await waitFor(() => expect(session.get()?.secret).toBe('swd_secret'));
    expect(entraSignIn.signIn).toHaveBeenCalledWith(goldenEntraConfig);
    expect(inner.mock.calls[0][0]).toBe(exchangeUrlFor(`https://${appProxyServer}`));
    const exchangeInit = inner.mock.calls[0][1] as RequestInit;
    expect(new Headers(exchangeInit.headers).get('Authorization')).toBe(
      `Bearer ${mockEntraSignInResult.accessToken}`,
    );
    expect(new Headers(exchangeInit.headers).get(SCRIBEWORKS_KEY_HEADER)).toBeNull();
    expect(session.get()?.entra).toEqual(goldenEntraConfig);
    expect(entraBacking.refreshToken).toBe(mockEntraSignInResult.refreshToken);
    expect(entraBacking.access).toEqual({
      accessToken: mockEntraSignInResult.accessToken,
      expiresAt: mockEntraSignInResult.expiresAt,
    });
    expect(writeOrder).toEqual(['refresh', 'access', 'session']);
  });

  it('SignIn_WhenAppProxyButNoEntraValues_ShouldSayNotSetUp', async () => {
    const inner = jest.fn();
    jest.spyOn(globalThis, 'fetch').mockImplementation(
      fakeAppProxy({
        token: 'unused',
        inner: inner as unknown as typeof fetch,
      }) as typeof fetch,
    );
    returnWith(
      (state) => `code=c0de&state=${state}&iss=${encodeURIComponent(`https://${appProxyServer}`)}`,
    );

    await render(<SignInScreen />);
    await signInTo(appProxyServer);

    expect(await screen.findByTestId(signInTestIds.error)).toHaveTextContent(
      "This server is behind Microsoft sign-in but isn't set up for the ScribeWorks app yet. Ask your admin.",
    );
    expect(WebBrowser.openAuthSessionAsync).toHaveBeenCalled();
    expect(inner).not.toHaveBeenCalled();
  });

  it('SignIn_WhenDirectServerSendsEntra_ShouldRunEntraLeg', async () => {
    const session = createFakeSessionStore();
    const entraBacking = {
      refreshToken: null as string | null,
      access: null as { accessToken: string; expiresAt: number } | null,
    };
    const entraTokens = createFakeEntraTokenStore(entraBacking);
    const entraSignIn = {
      signIn: jest.fn().mockResolvedValue(mockEntraSignInResult),
      refresh: jest.fn(),
    };
    const inner = jest
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(golden), { status: 201 }));
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(options())
      .mockImplementation(inner as unknown as typeof fetch);
    jest.mocked(WebBrowser.openAuthSessionAsync).mockImplementationOnce(async (url) => {
      const state = new URL(url).searchParams.get('state');
      const params = new URLSearchParams(entraGolden.openAppUrl.split('?')[1] ?? '');
      if (state) params.set('state', state);
      return { type: 'success', url: `scribeworks://signed-in?${params.toString()}` };
    });

    await render(
      <ServicesProvider overrides={{ session, entraSignIn, entraTokens }}>
        <SignInScreen />
      </ServicesProvider>,
    );
    await signInTo('scribe.example.com');

    await waitFor(() => expect(session.get()?.secret).toBe('swd_secret'));
    expect(entraSignIn.signIn).toHaveBeenCalledWith(goldenEntraConfig);
    expect(inner.mock.calls[0][0]).toBe(exchangeUrlFor('https://scribe.example.com'));
    const exchangeInit = inner.mock.calls[0][1] as RequestInit;
    expect(new Headers(exchangeInit.headers).get('Authorization')).toBe(
      `Bearer ${mockEntraSignInResult.accessToken}`,
    );
    expect(new Headers(exchangeInit.headers).get(SCRIBEWORKS_KEY_HEADER)).toBeNull();
    expect(session.get()?.entra).toEqual(goldenEntraConfig);
    expect(entraBacking.refreshToken).toBe(mockEntraSignInResult.refreshToken);
    expect(entraBacking.access).toEqual({
      accessToken: mockEntraSignInResult.accessToken,
      expiresAt: mockEntraSignInResult.expiresAt,
    });
  });

  it('SignIn_WhenEntraCancelled_ShouldShowQuietNote', async () => {
    jest.spyOn(globalThis, 'fetch').mockImplementation(
      fakeAppProxy({
        token: 'unused',
        inner: jest.fn() as unknown as typeof fetch,
      }) as typeof fetch,
    );
    jest.mocked(WebBrowser.openAuthSessionAsync).mockImplementationOnce(async (url) => {
      const state = new URL(url).searchParams.get('state');
      const params = new URLSearchParams(entraGolden.openAppUrl.split('?')[1] ?? '');
      if (state) params.set('state', state);
      return { type: 'success', url: `scribeworks://signed-in?${params.toString()}` };
    });
    const entraSignIn = {
      signIn: jest.fn().mockRejectedValue(new EntraSignInError('cancelled')),
      refresh: jest.fn(),
    };

    await render(
      <ServicesProvider overrides={{ entraSignIn }}>
        <SignInScreen />
      </ServicesProvider>,
    );
    await signInTo(appProxyServer);

    expect(await screen.findByText('Sign-in cancelled')).toBeOnTheScreen();
    expect(screen.queryByTestId(signInTestIds.error)).toBeNull();
  });

  it('SignIn_WhenPlainServer_ShouldMatchToday', async () => {
    const entraSignIn = {
      signIn: jest.fn(),
      refresh: jest.fn(),
    };
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(options())
      .mockResolvedValue(new Response(JSON.stringify(golden), { status: 201 }));
    returnWith((state) => `code=c0de&state=${state}&iss=${iss}`);

    const session = createFakeSessionStore();
    await render(
      <ServicesProvider overrides={{ session, entraSignIn }}>
        <SignInScreen />
      </ServicesProvider>,
    );
    await signInTo();

    await waitFor(() => expect(session.get()?.secret).toBe('swd_secret'));
    expect(entraSignIn.signIn).not.toHaveBeenCalled();
    const exchangeCall = fetchSpy.mock.calls.find((call) => call[0] === exchangeUrl);
    expect(exchangeCall).toBeDefined();
    expect(
      new Headers((exchangeCall![1] as RequestInit).headers).get(SCRIBEWORKS_KEY_HEADER),
    ).toBeNull();
    expect(session.get()?.entra).toBeUndefined();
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
  // SCR-1362: on a short phone the keyboard covered the field and the button.
  it('SignIn_WhenKeyboardCoversTheForm_ShouldScrollItAboveTheKeyboard', async () => {
    const listeners: Record<string, () => void> = {};
    jest.spyOn(Keyboard, 'addListener').mockImplementation((event, listener) => {
      listeners[event] = listener as () => void;
      return { remove: jest.fn() } as unknown as ReturnType<typeof Keyboard.addListener>;
    });
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo');
    await render(<SignInScreen />);
    const form = screen.getByTestId(signInTestIds.server).parent!;
    const block = form.parent!;
    // The block sits in the scroll content, which sits in the ScrollView.
    const scrollView = block.parent!.parent!;
    const layout = (y: number, height: number) => ({
      nativeEvent: { layout: { x: 0, y, width: 360, height } },
    });

    await fireEvent(block, 'layout', layout(150, 380));
    await fireEvent(form, 'layout', layout(190, 140));
    await fireEvent(scrollView, 'layout', layout(0, 680));
    expect(scrollTo).not.toHaveBeenCalled();

    // The keyboard takes the bottom 370 dp: the form ends at 150 + 330 = 480, so it scrolls 480 + 16 - 310.
    await act(async () => listeners.keyboardDidShow());
    await fireEvent(scrollView, 'layout', layout(0, 310));
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 186, animated: false });

    // Once it is down, a layout change leaves the scroll alone.
    scrollTo.mockClear();
    await act(async () => listeners.keyboardDidHide());
    await fireEvent(scrollView, 'layout', layout(0, 680));
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
