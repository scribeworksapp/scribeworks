import { renderRouter, screen } from 'expo-router/testing-library';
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
import { ToastProvider } from './theme/Toast';

// Every v1 route file, rendered alone (no root layout, so no ServicesProvider; ToastProvider stands in for the root
// layout's FeedbackRoot) at its URL. Only the screen's root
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

describe('routes', () => {
  it.each(routes)('every v1 screen resolves: $url', async ({ url, file, component, testId }) => {
    await renderRouter({ [file]: component }, { initialUrl: url, wrapper: ToastProvider });

    expect(await screen.findByTestId(testId)).toBeOnTheScreen();
  });
});

describe('voice profile routes', () => {
  it('voice-profile renders voice-profile-screen', async () => {
    await renderRouter(
      { 'voice-profile': VoiceProfile },
      { initialUrl: '/voice-profile', wrapper: ToastProvider },
    );

    expect(await screen.findByTestId('voice-profile-screen')).toBeOnTheScreen();
  });

  it('voice-profile-read renders read-passage-screen', async () => {
    await renderRouter(
      { 'voice-profile-read': VoiceProfileRead },
      { initialUrl: '/voice-profile-read?consentId=c1', wrapper: ToastProvider },
    );

    expect(await screen.findByTestId('read-passage-screen')).toBeOnTheScreen();
  });
});
