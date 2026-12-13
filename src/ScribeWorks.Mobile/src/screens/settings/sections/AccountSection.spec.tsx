import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { createAuthHeaderSource } from '../../../auth/createAuthHeaderSource';
import { withSessionAuth } from '../../../testing/withSessionAuth';
import { SCRIBEWORKS_KEY_HEADER } from '../../../auth/requestHeaders';
import { createFakeSessionStore } from '../../../core/session/fakeSessionStore';
import { createFakeEntraSignIn } from '../../../signIn/entra/fakeEntraSignIn';
import { createFakeEntraTokenStore } from '../../../signIn/entra/fakeEntraTokenStore';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { golden } from '../../../upload/goldenShape';
import { ApiFailure } from '../../../core/upload/RecordingsApi';
import { createFakeRecordingsApi } from '../../../core/upload/fakeUpload';
import { AccountSection, accountTestIds } from './AccountSection';

// The height of the row a text sits in: the first ancestor whose style sets one.
function rowHeight(element: ReturnType<typeof screen.getByText>): number | undefined {
  for (let node: typeof element | null = element; node; node = node.parent) {
    const style = StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>);
    // Two-line rows have a least height: they grow with the text size.
    const height = style?.minHeight ?? style?.height;
    if (typeof height === 'number') return height;
  }
  return undefined;
}

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));

const optionsUrl = 'https://scribe.example/api/app/auth/options';
const devicesUrl = 'https://scribe.example/api/app/auth/device-sessions';

// Answers each URL the section reads; anything else is a 404.
function serve(routes: Record<string, () => Response>) {
  return jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const make = routes[String(input)];
    return make ? make() : new Response(null, { status: 404 });
  });
}

describe('account', () => {
  beforeEach(() => mockPush.mockClear());
  afterEach(() => jest.restoreAllMocks());

  it('sign out ends the session', async () => {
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
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 204 }));

    await render(
      <ServicesProvider overrides={withSessionAuth(session, {})}>
        <AccountSection />
      </ServicesProvider>,
    );
    expect(screen.getByText('scribe.example')).toBeOnTheScreen();
    expect(screen.getByText(/sam@example.com/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(accountTestIds.signOut));

    await waitFor(() => expect(session.get()).toBeNull());
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://scribe.example/api/app/auth/device-sessions/current',
      { method: 'DELETE', headers: { Authorization: 'Bearer swd_x' } },
    );
  });

  const signedIn = () =>
    createFakeSessionStore({
      serverUrl: 'https://scribe.example',
      secret: 'swd_x',
      deviceId: 'd1',
      me: {
        signedIn: true,
        name: 'Sam',
        email: 'sam@acme.example',
        photoUrl: null,
        state: 'approved',
        isAdmin: false,
      },
    });

  it('AccountSection shows "Signed in through Acme sign-in"', async () => {
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify(golden('identity/auth-options-proxy.json'))));
    await render(
      <ServicesProvider overrides={withSessionAuth(signedIn(), {})}>
        <AccountSection />
      </ServicesProvider>,
    );
    expect(await screen.findByText('Acme sign-in · sam@acme.example')).toBeOnTheScreen();
    expect(fetchSpy).toHaveBeenCalledWith(optionsUrl, {
      headers: { Authorization: 'Bearer swd_x' },
    });
    // Design-driven: Settings now also reads device-sessions for This phone, so the options URL is counted on its own.
    expect(fetchSpy.mock.calls.filter(([url]) => String(url) === optionsUrl)).toHaveLength(1);
  });

  it('AccountSection shows "with Google" for a Google server', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify(golden('identity/auth-options.json'))));
    await render(
      <ServicesProvider overrides={withSessionAuth(signedIn(), {})}>
        <AccountSection />
      </ServicesProvider>,
    );
    expect(await screen.findByText('Signed in with Google as sam@acme.example')).toBeOnTheScreen();
  });

  const admin = () =>
    createFakeSessionStore({
      serverUrl: 'https://scribe.example',
      secret: 'swd_x',
      deviceId: 'd1',
      me: {
        signedIn: true,
        name: 'Ada',
        email: 'ada@acme.example',
        photoUrl: null,
        state: 'approved',
        isAdmin: true,
      },
    });

  const devices = () => new Response(JSON.stringify(golden('device-sign-in/device-sessions.json')));

  it("This phone shows the current row's name and the server's sign-in label", async () => {
    const fetchSpy = serve({
      [optionsUrl]: () => new Response(JSON.stringify(golden('identity/auth-options-proxy.json'))),
      [devicesUrl]: devices,
    });
    await render(
      <ServicesProvider overrides={withSessionAuth(signedIn(), {})}>
        <AccountSection />
      </ServicesProvider>,
    );
    expect(await screen.findByText('Pixel 9')).toBeOnTheScreen();
    expect(screen.getByText('This phone')).toBeOnTheScreen();
    expect(
      screen.getByText(
        "Its own key since 5 Dec 2026, 08:02. Uploads don't need the proxy's session.",
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByText('Galaxy Tab')).not.toBeOnTheScreen();
    expect(fetchSpy).toHaveBeenCalledWith(devicesUrl, {
      headers: { Authorization: 'Bearer swd_x' },
    });
  });

  it('This phone leaves the proxy sentence off on a Google server', async () => {
    serve({
      [optionsUrl]: () => new Response(JSON.stringify(golden('identity/auth-options.json'))),
      [devicesUrl]: devices,
    });
    await render(
      <ServicesProvider overrides={withSessionAuth(signedIn(), {})}>
        <AccountSection />
      </ServicesProvider>,
    );
    expect(await screen.findByText('Its own key since 5 Dec 2026, 08:02.')).toBeOnTheScreen();
  });

  it('Sign this phone out runs sign-out and shows the note', async () => {
    const session = signedIn();
    const fetchSpy = serve({
      [`${devicesUrl}/current`]: () => new Response(null, { status: 204 }),
    });
    await render(
      <ServicesProvider overrides={withSessionAuth(session, {})}>
        <AccountSection />
      </ServicesProvider>,
    );
    expect(screen.getByText('Waiting uploads stay on the phone')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Sign this phone out' }));
    await waitFor(() => expect(session.get()).toBeNull());
    expect(fetchSpy).toHaveBeenCalledWith(`${devicesUrl}/current`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer swd_x' },
    });
  });

  it('signs out even when the server cannot be reached', async () => {
    const session = signedIn();
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
    await render(
      <ServicesProvider overrides={withSessionAuth(session, {})}>
        <AccountSection />
      </ServicesProvider>,
    );
    await fireEvent.press(screen.getByTestId(accountTestIds.signOut));
    await waitFor(() => expect(session.get()).toBeNull());
  });

  it('Your account reads Member, and Admin for an admin', async () => {
    serve({});
    const { unmount } = await render(
      <ServicesProvider overrides={withSessionAuth(signedIn(), {})}>
        <AccountSection />
      </ServicesProvider>,
    );
    expect(screen.getByText('YOUR ACCOUNT')).toBeOnTheScreen();
    expect(screen.getByLabelText('Role, Member')).toBeOnTheScreen();
    await unmount();
    await render(
      <ServicesProvider overrides={withSessionAuth(admin(), {})}>
        <AccountSection />
      </ServicesProvider>,
    );
    expect(screen.getByLabelText('Role, Admin')).toBeOnTheScreen();
  });

  it('Shared with you shows the count and opens the shared list', async () => {
    serve({});
    const api = createFakeRecordingsApi();
    const page = await api.listShared();
    api.listShared = async () => ({ ...page, counts: { ...page.counts, sharedWithMe: 12 } });
    await render(
      <ServicesProvider overrides={{ ...withSessionAuth(signedIn(), {}), api }}>
        <AccountSection />
      </ServicesProvider>,
    );
    expect(await screen.findByText('12')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Shared with you, 12' }));
    expect(mockPush).toHaveBeenCalledWith('/?shared=1');
  });

  it('a failed shared read leaves the row without a count', async () => {
    serve({});
    const api = createFakeRecordingsApi();
    api.listShared = async () => {
      throw new Error('offline');
    };
    const failing = jest.spyOn(api, 'listShared');
    await render(
      <ServicesProvider overrides={{ ...withSessionAuth(signedIn(), {}), api }}>
        <AccountSection />
      </ServicesProvider>,
    );
    await waitFor(() => expect(failing).toHaveBeenCalled());
    await failing.mock.results[0].value.catch(() => undefined);
    expect(screen.getByRole('button', { name: 'Shared with you' })).toBeOnTheScreen();
  });

  it('a refused shared read re-checks the session, which signs out when the server ended it', async () => {
    serve({});
    const session = signedIn();
    const api = createFakeRecordingsApi();
    api.listShared = async () => {
      throw new ApiFailure('unauthorized', 401);
    };
    const me = jest
      .spyOn(api, 'me')
      .mockResolvedValue({ signedIn: false } as Awaited<ReturnType<typeof api.me>>);
    await render(
      <ServicesProvider overrides={{ ...withSessionAuth(session, {}), api }}>
        <AccountSection />
      </ServicesProvider>,
    );
    await waitFor(() => expect(me).toHaveBeenCalled());
    await waitFor(() => expect(session.get()).toBeNull());
  });

  it.each([
    ['a refused call', () => new Response(null, { status: 401 })],
    ['a body with no devices', () => new Response('{}')],
    ['a body that is not JSON', () => new Response('<html>')],
    [
      'no current row',
      () =>
        new Response(
          JSON.stringify({ devices: [{ deviceName: 'X', signedInLabel: 'y', current: false }] }),
        ),
    ],
  ])(
    '%s says it could not load This phone but keeps the section working',
    async (_name, answer) => {
      serve({ [devicesUrl]: answer });
      await render(
        <ServicesProvider overrides={withSessionAuth(signedIn(), {})}>
          <AccountSection />
        </ServicesProvider>,
      );
      await waitFor(() => expect(screen.getByText('Member')).toBeOnTheScreen());
      expect(screen.getByText('This phone')).toBeOnTheScreen();
      expect(screen.getByText("Couldn't load details")).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Sign this phone out' })).toBeOnTheScreen();
      expect(screen.getByText('scribe.example')).toBeOnTheScreen();
    },
  );

  it('a network failure on device-sessions says it could not load This phone', async () => {
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
    await render(
      <ServicesProvider overrides={withSessionAuth(signedIn(), {})}>
        <AccountSection />
      </ServicesProvider>,
    );
    await waitFor(() => expect(screen.getByText('Member')).toBeOnTheScreen());
    expect(await screen.findByText("Couldn't load details")).toBeOnTheScreen();
  });

  it('This phone is drawn at once with its title, before the read answers', async () => {
    jest.spyOn(globalThis, 'fetch').mockReturnValue(new Promise<Response>(() => undefined));
    await render(
      <ServicesProvider overrides={withSessionAuth(signedIn(), {})}>
        <AccountSection />
      </ServicesProvider>,
    );
    expect(await screen.findByText('This phone')).toBeOnTheScreen();
    expect(screen.queryByText("Couldn't load details")).not.toBeOnTheScreen();
  });

  it('AccountSection with an Entra session sends both headers on all three fetches', async () => {
    const session = createFakeSessionStore({
      serverUrl: 'https://scribe.example',
      secret: 'swd_x',
      deviceId: 'd1',
      me: {
        signedIn: true,
        name: 'Sam',
        email: 'sam@acme.example',
        photoUrl: null,
        state: 'approved',
        isAdmin: false,
      },
      entra: {
        tenant: '11111111-2222-3333-4444-555555555555',
        clientId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
        scope: 'https://scribe.example.com/user_impersonation',
      },
    });
    const authHeaders = createAuthHeaderSource(
      session,
      createFakeEntraTokenStore({
        refreshToken: 'refresh',
        access: { accessToken: 'entra-access', expiresAt: 9_999_999_999 },
      }),
      createFakeEntraSignIn(),
      () => 0,
    );
    const expectedHeaders = {
      Authorization: 'Bearer entra-access',
      [SCRIBEWORKS_KEY_HEADER]: 'swd_x',
    };
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === optionsUrl) {
        return new Response(JSON.stringify(golden('identity/auth-options-proxy.json')));
      }
      if (url === devicesUrl) {
        return new Response(
          JSON.stringify({
            devices: [{ current: true, deviceName: 'Phone', signedInLabel: 'Today' }],
          }),
        );
      }
      if (url.endsWith('/device-sessions/current')) {
        return new Response(null, { status: 204 });
      }
      return new Response(null, { status: 404 });
    });
    await render(
      <ServicesProvider overrides={{ session, authHeaders }}>
        <AccountSection />
      </ServicesProvider>,
    );
    await waitFor(() => expect(screen.getByText('This phone')).toBeOnTheScreen());
    for (const url of [optionsUrl, devicesUrl]) {
      const call = fetchSpy.mock.calls.find(([u]) => String(u) === url);
      expect(call?.[1]?.headers).toMatchObject(expectedHeaders);
    }
    await fireEvent.press(screen.getByTestId(accountTestIds.signOut));
    await waitFor(() => expect(session.get()).toBeNull());
    const deleteCall = fetchSpy.mock.calls.find(([u]) =>
      String(u).endsWith('/device-sessions/current'),
    );
    expect(deleteCall?.[1]?.headers).toMatchObject(expectedHeaders);
  });

  it('AccountSection: shows the server as its host only', async () => {
    const session = createFakeSessionStore({
      serverUrl: 'https://scribe.acme.example/app/base',
      secret: 'swd_x',
      deviceId: 'd1',
      me: {
        signedIn: true,
        name: 'Sam',
        email: 'sam@acme.example',
        photoUrl: null,
        state: 'approved',
        isAdmin: false,
      },
    });
    serve({});
    await render(
      <ServicesProvider overrides={withSessionAuth(session, {})}>
        <AccountSection />
      </ServicesProvider>,
    );
    const host = screen.getByText('scribe.acme.example');
    expect(host).toBeOnTheScreen();
    expect(host.props.numberOfLines).toBe(1);
    expect(screen.queryByText(/https:\/\//)).not.toBeOnTheScreen();
  });

  it('AccountSection: Sign out is busy and ignores a second tap', async () => {
    const session = signedIn();
    let finish: () => void = () => undefined;
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(
      (input) =>
        new Promise<Response>((resolve) => {
          if (String(input).endsWith('/device-sessions/current')) {
            finish = () => resolve(new Response(null, { status: 204 }));
          } else {
            resolve(new Response(null, { status: 404 }));
          }
        }),
    );
    await render(
      <ServicesProvider overrides={withSessionAuth(session, {})}>
        <AccountSection />
      </ServicesProvider>,
    );
    const button = () => screen.getByRole('button', { name: 'Sign this phone out' });
    await fireEvent.press(button());
    expect(button()).toBeBusy();
    await fireEvent.press(button());
    const deletes = () =>
      fetchSpy.mock.calls.filter(
        ([, init]) => (init as RequestInit | undefined)?.method === 'DELETE',
      );
    expect(deletes()).toHaveLength(1);
    await act(async () => finish());
    await waitFor(() => expect(session.get()).toBeNull());
  });

  it('AccountSection: two-line rows are 56 dp, the Server row and Sign out included', async () => {
    serve({});
    await render(
      <ServicesProvider overrides={withSessionAuth(signedIn(), {})}>
        <AccountSection />
      </ServicesProvider>,
    );
    expect(rowHeight(screen.getByText('scribe.example'))).toBe(56);
    expect(rowHeight(screen.getByText('Sign this phone out'))).toBe(56);
  });
});
