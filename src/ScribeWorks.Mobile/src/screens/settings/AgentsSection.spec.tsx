import { fireEvent, render, screen } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Linking } from 'react-native';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { ServicesProvider } from '../../services/ServicesProvider';
import { AgentsSection } from './AgentsSection';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return { useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]) };
});

const golden = (name: string) =>
  readFileSync(resolve(__dirname, '../../../../contracts/agents', name), 'utf8');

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

function show(session = signedIn()) {
  return render(
    <ServicesProvider overrides={{ session }}>
      <AgentsSection />
    </ServicesProvider>,
  );
}

const answer = (body: string, status = 200) =>
  jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(body, { status }));

describe('agents section', () => {
  afterEach(() => jest.restoreAllMocks());

  it('shows the count and summary', async () => {
    answer(golden('agents-page.json'));
    await show();
    expect(await screen.findByText('Connected agents')).toBeOnTheScreen();
    expect(screen.getByText('Claude used today 10:41 · manage on the web')).toBeOnTheScreen();
    expect(screen.getByText('2')).toBeOnTheScreen();
  });

  it('shows none connected', async () => {
    answer(golden('agents-page-empty.json'));
    await show();
    expect(await screen.findByText('No agents connected · connect on the web')).toBeOnTheScreen();
  });

  it('opens W7 in the browser', async () => {
    answer(golden('agents-page.json'));
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue();
    await show();
    await fireEvent.press(await screen.findByText('Connected agents'));
    expect(open).toHaveBeenCalledWith('https://scribe.example.com/settings/agents#connected');
  });

  it('hides when signed out', async () => {
    const fetchSpy = answer(golden('agents-page.json'));
    const session = signedIn();
    await session.clear();
    await show(session);
    expect(screen.queryByText('Connected agents')).not.toBeOnTheScreen();
    expect(screen.queryByText('AGENTS')).not.toBeOnTheScreen();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("says it couldn't load", async () => {
    answer('{}', 500);
    await show();
    expect(await screen.findByText("Couldn't load agents")).toBeOnTheScreen();
    expect(screen.queryByText('Connected agents')).not.toBeOnTheScreen();
  });
});
