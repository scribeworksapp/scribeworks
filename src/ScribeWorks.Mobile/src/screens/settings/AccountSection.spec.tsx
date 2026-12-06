import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { ServicesProvider } from '../../services/ServicesProvider';
import { golden } from '../../upload/goldenShape';
import { AccountSection, accountTestIds } from './AccountSection';

describe('account', () => {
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
      <ServicesProvider overrides={{ session }}>
        <AccountSection />
      </ServicesProvider>,
    );
    expect(screen.getByText('https://scribe.example')).toBeOnTheScreen();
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
      <ServicesProvider overrides={{ session: signedIn() }}>
        <AccountSection />
      </ServicesProvider>,
    );
    expect(
      await screen.findByText('Signed in through Acme sign-in as sam@acme.example'),
    ).toBeOnTheScreen();
    expect(fetchSpy).toHaveBeenCalledWith('https://scribe.example/api/app/auth/options');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('AccountSection shows "with Google" for a Google server', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify(golden('identity/auth-options.json'))));
    await render(
      <ServicesProvider overrides={{ session: signedIn() }}>
        <AccountSection />
      </ServicesProvider>,
    );
    expect(await screen.findByText('Signed in with Google as sam@acme.example')).toBeOnTheScreen();
  });
});
