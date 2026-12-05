import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { createFakeWebhooksApi } from '../../core/webhooks/fakeWebhooksApi';
import { ServicesProvider } from '../../services/ServicesProvider';
import { IntegrationsSection } from './IntegrationsSection';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return { useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]) };
});

const session = () =>
  createFakeSessionStore({
    serverUrl: 'https://scribe.example.com',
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

describe('integrations', () => {
  afterEach(() => jest.restoreAllMocks());

  it("shows my webhooks and the server's in words", async () => {
    const webhooks = createFakeWebhooksApi();
    webhooks.summaryValue = { ...webhooks.summaryValue, mineOn: 2, serverCount: 1 };
    await render(
      <ServicesProvider overrides={{ webhooks, session: session() }}>
        <IntegrationsSection />
      </ServicesProvider>,
    );
    expect(
      await screen.findByText('2 of yours on · 1 server webhooks also get your recordings'),
    ).toBeOnTheScreen();
    expect(screen.getByText('Webhooks')).toBeOnTheScreen();
    expect(
      screen.getByText(/scribe\.example\.com\/settings\/webhooks in the browser/),
    ).toBeOnTheScreen();
  });

  it('leaves out a part that is zero, and says None yet when both are', async () => {
    const webhooks = createFakeWebhooksApi();
    await render(
      <ServicesProvider overrides={{ webhooks, session: session() }}>
        <IntegrationsSection />
      </ServicesProvider>,
    );
    expect(await screen.findByText('None yet')).toBeOnTheScreen();
  });

  it('leaves out the server part when only mine are on', async () => {
    const webhooks = createFakeWebhooksApi();
    webhooks.summaryValue = { ...webhooks.summaryValue, mineOn: 2 };
    await render(
      <ServicesProvider overrides={{ webhooks, session: session() }}>
        <IntegrationsSection />
      </ServicesProvider>,
    );
    expect(await screen.findByText('2 of yours on')).toBeOnTheScreen();
  });

  it('leaves out my part when only server webhooks exist', async () => {
    const webhooks = createFakeWebhooksApi();
    webhooks.summaryValue = { ...webhooks.summaryValue, serverCount: 3 };
    await render(
      <ServicesProvider overrides={{ webhooks, session: session() }}>
        <IntegrationsSection />
      </ServicesProvider>,
    );
    expect(await screen.findByText('3 server webhooks also get your recordings')).toBeOnTheScreen();
  });

  it('shows a failing pill', async () => {
    const webhooks = createFakeWebhooksApi();
    webhooks.summaryValue = { ...webhooks.summaryValue, mineOn: 3, mineFailing: 2 };
    await render(
      <ServicesProvider overrides={{ webhooks, session: session() }}>
        <IntegrationsSection />
      </ServicesProvider>,
    );
    expect(await screen.findByText('2 failing')).toBeOnTheScreen();
    expect(screen.getByText('3 of yours on')).toBeOnTheScreen();
  });

  it('tapping opens the web page', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue();
    const webhooks = createFakeWebhooksApi();
    webhooks.summaryValue.settingsUrl = 'https://public.example.org/settings/webhooks';
    await render(
      <ServicesProvider overrides={{ webhooks, session: session() }}>
        <IntegrationsSection />
      </ServicesProvider>,
    );
    await screen.findByText('None yet');
    await fireEvent.press(screen.getByRole('link'));
    expect(open).toHaveBeenCalledWith('https://public.example.org/settings/webhooks');
  });

  it('says "the server" when the address from the server is malformed', async () => {
    const webhooks = createFakeWebhooksApi();
    webhooks.summaryValue.settingsUrl = 'not an address';
    await render(
      <ServicesProvider overrides={{ webhooks, session: session() }}>
        <IntegrationsSection />
      </ServicesProvider>,
    );
    expect(
      await screen.findByText(/Tapping opens the server\/settings\/webhooks/),
    ).toBeOnTheScreen();
  });

  it("with no session and no answer, says it can't reach the server and opens nothing", async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue();
    open.mockClear(); // calls from the test before are still counted
    const webhooks = createFakeWebhooksApi();
    webhooks.failWith = new Error('offline');
    await render(
      <ServicesProvider overrides={{ webhooks, session: createFakeSessionStore(null) }}>
        <IntegrationsSection />
      </ServicesProvider>,
    );
    expect(await screen.findByText("Can't reach the server")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('link'));
    expect(open).not.toHaveBeenCalled();
  });

  it("says so when the server can't be reached, and still opens the page", async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue();
    const webhooks = createFakeWebhooksApi();
    webhooks.failWith = new Error('offline');
    await render(
      <ServicesProvider overrides={{ webhooks, session: session() }}>
        <IntegrationsSection />
      </ServicesProvider>,
    );
    expect(await screen.findByText("Can't reach the server")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('link'));
    expect(open).toHaveBeenCalledWith('https://scribe.example.com/settings/webhooks');
  });
});
