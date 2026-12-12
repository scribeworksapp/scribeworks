import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { createFakeAgentsApi, fakeAgentsPage } from '../../agents/fakeAgentsApi';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { createFakeWebhooksApi } from '../../core/webhooks/fakeWebhooksApi';
import { ServicesProvider } from '../../services/ServicesProvider';
import { useConnectionsSummary } from './connections';
import { regainFocus } from '../../test-support/expoRouterFocus';

jest.mock('expo-router', () => jest.requireActual('../../test-support/expoRouterFocus'));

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

function summary(overrides: Parameters<typeof ServicesProvider>[0]['overrides']) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ServicesProvider overrides={{ session: session(), ...overrides }}>{children}</ServicesProvider>
  );
  return renderHook(() => useConnectionsSummary(), { wrapper });
}

describe('connections summary', () => {
  it('ConnectionsSummaryCountsAgentsAndWebhooks', async () => {
    const webhooks = createFakeWebhooksApi();
    webhooks.summaryValue = { ...webhooks.summaryValue, mineOn: 1 };
    const hook = await summary({ agents: createFakeAgentsApi(), webhooks });
    await waitFor(() => expect(hook.result.current.text).toBe('2 agents · 1 webhook'));
    expect(hook.result.current.needsAction).toBe(false);
  });

  it('ConnectionsSummaryCountsServerWebhooksToo', async () => {
    const webhooks = createFakeWebhooksApi();
    webhooks.summaryValue = { ...webhooks.summaryValue, mineOn: 1, serverCount: 2 };
    const agents = createFakeAgentsApi({
      ...fakeAgentsPage,
      agents: fakeAgentsPage.agents.slice(0, 1),
    });
    const hook = await summary({ agents, webhooks });
    await waitFor(() => expect(hook.result.current.text).toBe('1 agent · 3 webhooks'));
  });

  it('ConnectionsSummarySaysNoneWhenBothAreEmpty', async () => {
    const agents = createFakeAgentsApi({ ...fakeAgentsPage, agents: [] });
    const hook = await summary({ agents, webhooks: createFakeWebhooksApi() });
    await waitFor(() => expect(hook.result.current.text).toBe('No agents or webhooks'));
  });

  it('ConnectionsSummarySaysCouldntLoadOnFailure', async () => {
    const hook = await summary({
      agents: createFakeAgentsApi(new Error('down')),
      webhooks: createFakeWebhooksApi(),
    });
    await waitFor(() => expect(hook.result.current.text).toBe("Couldn't load"));
    expect(hook.result.current.needsAction).toBe(false);

    const webhooks = createFakeWebhooksApi();
    webhooks.failWith = new Error('down');
    const other = await summary({ agents: createFakeAgentsApi(), webhooks });
    await waitFor(() => expect(other.result.current.text).toBe("Couldn't load"));
  });

  it('ConnectionsSummaryReadsAgainWhenTheListRegainsFocus', async () => {
    const webhooks = createFakeWebhooksApi();
    const hook = await summary({ agents: createFakeAgentsApi(), webhooks });
    await waitFor(() => expect(hook.result.current.text).toBe('2 agents · 0 webhooks'));
    webhooks.summaryValue = { ...webhooks.summaryValue, mineOn: 3 };
    await act(async () => regainFocus());
    await waitFor(() => expect(hook.result.current.text).toBe('2 agents · 3 webhooks'));
  });

  it('SummaryObjectStaysTheSameAcrossRenders', async () => {
    const hook = await summary({
      agents: createFakeAgentsApi(),
      webhooks: createFakeWebhooksApi(),
    });
    await waitFor(() => expect(hook.result.current.text).not.toBe(''));
    const first = hook.result.current;
    await hook.rerender(undefined);
    expect(hook.result.current).toBe(first);
  });
});
