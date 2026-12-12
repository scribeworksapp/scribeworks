import { render, renderHook, screen } from '@testing-library/react-native';
import type { ComponentType } from 'react';
import { createFakeAgentsApi, fakeUnusedAgentsPage } from '../../../agents/fakeAgentsApi';
import { createFakeSessionStore } from '../../../core/session/fakeSessionStore';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { sectionTestId, type SectionModule, type SettingsSectionId } from '../../../settings/types';
import { ToastProvider } from '../../../theme';
import { withSessionAuth } from '../../../testing/withSessionAuth';
import { section as account } from './AccountSection';
import { section as aboutApp } from './AboutAppSection';
import { section as agents } from './AgentsSection';
import { section as aiServer } from './AiServerSection';
import { section as cleanup } from './CleanupSection';
import { section as help } from './HelpSection';
import { section as languages } from './LanguagesSection';
import { section as permissions } from './PermissionsSection';
import { section as recordingStart } from './RecordingStartSection';
import { section as setup } from './SetupSection';
import { section as speakers } from './SpeakersSection';
import { section as speechModel } from './SpeechModelSection';
import { section as uploadStorage } from './UploadStorageSection';
import { section as vocabulary } from './VocabularySection';
import { section as webhooks } from './WebhooksSection';
import { section as whenItRuns } from './WhenItRunsSection';
import { section as whoCanJoin } from './WhoCanJoinSection';

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
  useIsFocused: () => true,
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual('react').useEffect(effect, [effect]),
}));

const all: Record<SettingsSectionId, SectionModule> = {
  languages,
  'speech-model': speechModel,
  vocabulary,
  speakers,
  cleanup,
  'ai-server': aiServer,
  permissions,
  'recording-start': recordingStart,
  'when-it-runs': whenItRuns,
  'upload-storage': uploadStorage,
  agents,
  webhooks,
  account,
  'who-can-join': whoCanJoin,
  setup,
  help,
  'about-app': aboutApp,
};

// The root testID each section that draws something keeps: the old id where there was one (K1).
const rootIds: Partial<Record<SettingsSectionId, string>> = {
  account: 'section-settings-account',
  'speech-model': 'section-settings-transcription',
  'when-it-runs': 'section-settings-locked-sync',
  'recording-start': 'section-settings-recording',
  'upload-storage': 'section-settings-upload',
  cleanup: 'section-settings-cleanup',
  agents: 'section-settings-agents',
  webhooks: 'section-settings-integrations',
  languages: sectionTestId('languages'),
  vocabulary: sectionTestId('vocabulary'),
  speakers: sectionTestId('speakers'),
  'ai-server': sectionTestId('ai-server'),
  setup: sectionTestId('setup'),
  help: sectionTestId('help'),
  'about-app': sectionTestId('about-app'),
};

function renderSection(Component: ComponentType) {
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
  return render(
    <ToastProvider>
      <ServicesProvider
        overrides={withSessionAuth(session, { agents: createFakeAgentsApi(fakeUnusedAgentsPage) })}
      >
        <Component />
      </ServicesProvider>
    </ToastProvider>,
  );
}

describe('settings sections', () => {
  beforeEach(() => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 404 }));
  });
  afterEach(() => jest.restoreAllMocks());

  it('EveryRowHasAUniqueRowId', () => {
    const ids = Object.values(all).flatMap((s) => s.search.map((e) => e.rowId));
    expect(ids.length).toBeGreaterThan(30);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('EveryRowHasAUniqueRowId: a row id starts with its section id and every entry has a title', () => {
    for (const [id, module] of Object.entries(all)) {
      expect(module.search.length).toBeGreaterThan(0);
      for (const entry of module.search) {
        expect(entry.rowId.startsWith(`${id}.`)).toBe(true);
        expect(entry.title.length).toBeGreaterThan(0);
      }
    }
  });

  it('EverySectionRootKeepsItsTestId', async () => {
    for (const [id, testId] of Object.entries(rootIds)) {
      const view = await renderSection(all[id as SettingsSectionId].Component);
      expect(await screen.findByTestId(testId!)).toBeOnTheScreen();
      await view.unmount();
    }
  });

  it('EverySectionRootKeepsItsTestId: AI on your server keeps its older id inside the new one', async () => {
    await renderSection(aiServer.Component);
    expect(await screen.findByTestId('ai-server-section')).toBeOnTheScreen();
  });

  it('WhoCanJoinIsHiddenUntilBuilt', async () => {
    const hook = await renderHook(() => whoCanJoin.useVisible?.());
    expect(hook.result.current).toBe(false);
    const view = await renderSection(whoCanJoin.Component);
    expect(view.toJSON()).toBeNull();
  });

  it('the placeholders draw nothing until their owners build them', async () => {
    for (const placeholder of [permissions]) {
      const view = await renderSection(placeholder.Component);
      expect(view.toJSON()).toBeNull();
      await view.unmount();
    }
  });

  it('only the switch rows draw themselves in search', () => {
    const withRow = Object.values(all)
      .flatMap((s) => s.search)
      .filter((e) => e.Row)
      .map((e) => e.title)
      .sort();
    expect(withRow).toEqual(
      [
        'Clean up new recordings',
        'Find speakers on this phone',
        'Haptics',
        'Only while charging',
        'Transcribe and upload',
        'Upload audio',
        'Use mobile data',
      ].sort(),
    );
  });
});
