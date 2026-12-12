import { fireEvent, render, screen } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Linking, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { createFakeAgentsApi, fakeUnusedAgentsPage } from '../../../agents/fakeAgentsApi';
import type { AgentsPage } from '../../../agents/agentsApi';
import { createFakeSessionStore } from '../../../core/session/fakeSessionStore';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { AgentsSection } from './AgentsSection';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return { useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]) };
});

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

const golden = (name: string) =>
  readFileSync(resolve(__dirname, '../../../../../contracts/agents', name), 'utf8');

const signedIn = () =>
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

const page = (name: string) => JSON.parse(golden(name)) as AgentsPage;

function show(agents = createFakeAgentsApi(page('agents-page.json')), session = signedIn()) {
  return render(
    <ServicesProvider overrides={{ session, agents }}>
      <AgentsSection />
    </ServicesProvider>,
  );
}

describe('agents section', () => {
  afterEach(() => jest.restoreAllMocks());

  it('shows the count and summary', async () => {
    await show();
    expect(await screen.findByText('Connected agents')).toBeOnTheScreen();
    expect(screen.getByText('Claude used today 10:41 · manage on the web')).toBeOnTheScreen();
    expect(screen.getByText('2')).toBeOnTheScreen();
  });

  it('shows the summary label as the server sent it when no agent has been used', async () => {
    await show(createFakeAgentsApi(fakeUnusedAgentsPage));
    expect(await screen.findByText('Nothing used yet 99 · manage on the web')).toBeOnTheScreen();
  });

  it('shows no summary text when agents exist but the label is null', async () => {
    await show(createFakeAgentsApi({ ...page('agents-page.json'), summaryLabel: null }));
    expect(await screen.findByText('Manage on the web')).toBeOnTheScreen();
    expect(screen.queryByText(/null/)).not.toBeOnTheScreen();
  });

  it('shows none connected', async () => {
    await show(createFakeAgentsApi(page('agents-page-empty.json')));
    expect(await screen.findByText('No agents connected · connect on the web')).toBeOnTheScreen();
  });

  it('opens W7 in the browser', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue();
    await show();
    await fireEvent.press(await screen.findByText('Connected agents'));
    expect(open).toHaveBeenCalledWith('https://scribe.example.com/settings/agents#connected');
  });

  it('hides when signed out', async () => {
    const agents = createFakeAgentsApi(page('agents-page.json'));
    const get = jest.spyOn(agents, 'get');
    const session = signedIn();
    await session.clear();
    await show(agents, session);
    expect(screen.queryByText('Connected agents')).not.toBeOnTheScreen();
    expect(screen.queryByText('AGENTS')).not.toBeOnTheScreen();
    expect(get).not.toHaveBeenCalled();
  });

  it("says it couldn't load", async () => {
    await show(createFakeAgentsApi(new Error('500')));
    expect(await screen.findByText("Couldn't load agents")).toBeOnTheScreen();
    expect(screen.queryByText('Connected agents')).not.toBeOnTheScreen();
  });

  it('AgentsSection: the Connected agents row is 56 dp', async () => {
    await show();
    expect(rowHeight(await screen.findByText('Connected agents'))).toBe(56);
  });
});
