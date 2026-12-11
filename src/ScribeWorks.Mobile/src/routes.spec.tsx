import { render, screen as rtlScreen } from '@testing-library/react-native';
import { renderRouter, screen } from 'expo-router/testing-library';
import { useReducedMotion } from 'react-native-reanimated';
import { RootStack } from './navigation/RootStack';
import { routeNames, routeRules } from './navigation/routeRules';
import IndexTab from '../app/(tabs)/index';
import SettingsTab from '../app/(tabs)/settings';
import SourcesTab from '../app/(tabs)/sources';
import PlaudDevice from '../app/plaud/[id]';
import PlaudConnect from '../app/plaud/connect';
import Record from '../app/record';
import Recording from '../app/recording/[id]';
import Shared from '../app/shared';
import Buttons from '../app/buttons-and-shortcuts';
import LockScreenStart from '../app/lock-screen-start';
import Vocabulary from '../app/vocabulary';
import VoiceProfile from '../app/voice-profile';
import VoiceProfileRead from '../app/voice-profile-read';
import SharedRecording from '../app/shared-recording/[id]';
import SignIn from '../app/sign-in';
import { screenTestIds } from './screens/screenTestIds';

// expo-router/testing-library registers its own reanimated mock, which throws under jest and leaves `{}`, replacing the
// hand-written fake in jest.setup.ts that the theme's controls need. Skip it (jest.setup.ts already sets up gesture-handler
// and worklets) and keep the one thing of its that renderRouter needs: a fixed link scheme.
jest.mock('expo-router/build/testing-library/mocks', () => ({}));
jest.mock('expo-linking', () => ({
  ...jest.requireActual('expo-linking'),
  createURL: (path: string) => `yourscheme://${path}`,
  resolveScheme: () => 'yourscheme',
  addEventListener: () => ({ remove: () => undefined }),
}));

// Every v1 route file, rendered alone (no root layout, so no ServicesProvider) at its URL. Only the screen's root
// testID is asserted, so the wave-1 tasks that replace each placeholder never have to change this test.
const routes = [
  { url: '/sign-in', file: 'sign-in', component: SignIn, testId: screenTestIds.signIn },
  { url: '/', file: 'index', component: IndexTab, testId: screenTestIds.recordings },
  { url: '/sources', file: 'sources', component: SourcesTab, testId: screenTestIds.sources },
  { url: '/settings', file: 'settings', component: SettingsTab, testId: screenTestIds.settings },
  { url: '/record', file: 'record', component: Record, testId: screenTestIds.record },
  {
    url: '/recording/r1',
    file: 'recording/[id]',
    component: Recording,
    testId: screenTestIds.recording,
  },
  {
    url: '/plaud/connect',
    file: 'plaud/connect',
    component: PlaudConnect,
    testId: screenTestIds.plaudConnect,
  },
  {
    url: '/plaud/p1',
    file: 'plaud/[id]',
    component: PlaudDevice,
    testId: screenTestIds.plaudDevice,
  },
  { url: '/shared', file: 'shared', component: Shared, testId: screenTestIds.shared },
  {
    url: '/vocabulary',
    file: 'vocabulary',
    component: Vocabulary,
    testId: screenTestIds.vocabulary,
  },
  {
    url: '/lock-screen-start',
    file: 'lock-screen-start',
    component: LockScreenStart,
    testId: screenTestIds.lockStart,
  },
  {
    url: '/buttons-and-shortcuts',
    file: 'buttons-and-shortcuts',
    component: Buttons,
    testId: screenTestIds.buttons,
  },
  {
    url: '/shared-recording/r1',
    file: 'shared-recording/[id]',
    component: SharedRecording,
    testId: screenTestIds.sharedRecording,
  },
];

// Records every Stack.Screen the root layout draws, so a spec can read the options each route gets.
const mockScreens: { name: string; options: Record<string, unknown> }[] = [];
jest.mock('expo-router', () => {
  const actual = jest.requireActual('expo-router');
  const Stack = Object.assign(({ children }: { children: unknown }) => <>{children}</>, {
    Screen: (props: { name: string; options: Record<string, unknown> }) => {
      mockScreens.push(props);
      return null;
    },
  });
  return { ...actual, Stack };
});

async function drawnScreens() {
  mockScreens.length = 0;
  await render(<RootStack />);
  return mockScreens.map(({ name, options }) => ({ name, options }));
}

describe('RootLayout', () => {
  afterEach(() => jest.mocked(useReducedMotion).mockReturnValue(false));

  it('RootLayout: no custom back button; drill-in screens allow the swipe back', async () => {
    const screens = await drawnScreens();

    expect(screens.map((s) => s.name).sort()).toEqual([...routeNames].sort());
    for (const { name, options } of screens) {
      const kind = routeRules[name as keyof typeof routeRules].kind;
      if (kind === 'drill-in') {
        expect(options.animation).toBe('default');
        expect(options.gestureEnabled).toBe(true);
        expect(options).not.toHaveProperty('headerLeft');
        expect(options).not.toHaveProperty('presentation');
      }
    }
  });

  it('RootLayout: task routes are modal with a close button', async () => {
    const tasks = (await drawnScreens()).filter(
      ({ name }) => routeRules[name as keyof typeof routeRules].kind === 'task',
    );

    expect(tasks).toHaveLength(5);
    for (const { options } of tasks) {
      expect(options.presentation).toBe('modal');
      expect(options.animation).toBe('slide_from_bottom');
      const headerLeft = options.headerLeft as () => React.JSX.Element;
      await render(headerLeft());
      expect(rtlScreen.getByLabelText('Close')).toBeOnTheScreen();
      await rtlScreen.unmount();
    }
  });

  it('RootLayout: Reduce Motion makes every animation a fade', async () => {
    jest.mocked(useReducedMotion).mockReturnValue(true);

    const screens = await drawnScreens();

    expect(screens.length).toBeGreaterThan(0);
    for (const { options } of screens) expect(options.animation).toBe('fade');
  });
});

describe('routes', () => {
  it.each(routes)('every v1 screen resolves: $url', async ({ url, file, component, testId }) => {
    await renderRouter({ [file]: component }, { initialUrl: url });

    expect(await screen.findByTestId(testId)).toBeOnTheScreen();
  });
});

describe('voice profile routes', () => {
  it('voice-profile renders voice-profile-screen', async () => {
    await renderRouter({ 'voice-profile': VoiceProfile }, { initialUrl: '/voice-profile' });

    expect(await screen.findByTestId('voice-profile-screen')).toBeOnTheScreen();
  });

  it('voice-profile-read renders read-passage-screen', async () => {
    await renderRouter(
      { 'voice-profile-read': VoiceProfileRead },
      { initialUrl: '/voice-profile-read?consentId=c1' },
    );

    expect(await screen.findByTestId('read-passage-screen')).toBeOnTheScreen();
  });
});
