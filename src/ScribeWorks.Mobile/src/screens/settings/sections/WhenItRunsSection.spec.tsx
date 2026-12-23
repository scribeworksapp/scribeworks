import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { Platform } from 'react-native';
import { createFakeHeadStartSettings } from '../../../core/headStart/fakeHeadStartSettings';
import { createFakeLockedSync } from '../../../core/lockedSync/fakeLockedSync';
import { createFakeLockedSyncSettings } from '../../../core/lockedSync/fakeLockedSyncSettings';
import { createFakeModelStore } from '../../../core/transcribe/fakeTranscribe';
import type { Services } from '../../../services/Services';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { searchSettings } from '../../../settings/search';
import { ToastProvider } from '../../../theme';
import { settingsSectionTestIds } from '../../screenTestIds';
import { section, WhenItRunsSection } from './WhenItRunsSection';

const platform = (os: 'android' | 'ios') =>
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });

const realOs = Platform.OS;
const mockDevice: { totalMemory: number | null } = { totalMemory: null };
jest.mock('expo-device', () => ({
  deviceName: 'Test phone',
  modelName: 'Pixel 9',
  osName: 'Android',
  isDevice: false,
  get totalMemory() {
    return mockDevice.totalMemory;
  },
}));
afterEach(() => {
  platform(realOs as 'android' | 'ios');
  mockDevice.totalMemory = null;
});

async function setup(os: 'android' | 'ios' = 'android') {
  platform(os);
  const lockedSyncSettings = createFakeLockedSyncSettings();
  const lockedSync = createFakeLockedSync();
  const headStartSettings = createFakeHeadStartSettings({}, os);
  const models = createFakeModelStore();
  await models.select('parakeet-tdt-0.6b-int8');
  return {
    lockedSyncSettings,
    lockedSync,
    headStartSettings,
    models,
    render: (ui: ReactElement = <WhenItRunsSection />) =>
      renderWith({ lockedSyncSettings, lockedSync, headStartSettings, models }, ui),
  };
}

async function renderWith(overrides: Partial<Services>, ui: ReactElement) {
  await render(
    <ToastProvider>
      <ServicesProvider overrides={overrides}>{ui}</ServicesProvider>
    </ToastProvider>,
  );
}

describe('LockedSyncSection', () => {
  it('LockedSyncSection_DefaultsOnOff', async () => {
    const t = await setup();
    await t.render();
    expect(screen.getByTestId(settingsSectionTestIds.lockedSync)).toBeOnTheScreen();
    expect(screen.getByRole('switch', { name: 'While the phone is locked' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Only while charging' })).not.toBeChecked();
  });
  it('LockedSyncSection_TogglesPersist', async () => {
    const t = await setup();
    await t.render();
    await fireEvent.press(screen.getByRole('switch', { name: 'While the phone is locked' }));
    await fireEvent.press(screen.getByRole('switch', { name: 'Only while charging' }));
    expect(t.lockedSyncSettings.get()).toEqual({
      transcribeWhileLocked: false,
      onlyWhileCharging: true,
    });
    expect(screen.getByRole('switch', { name: 'While the phone is locked' })).not.toBeChecked();
    expect(screen.getByRole('switch', { name: 'Only while charging' })).toBeChecked();
  });
  it('LockedSyncSection: a toggle rolls back with a toast when the save fails', async () => {
    const t = await setup();
    jest.spyOn(t.lockedSyncSettings, 'set').mockRejectedValue(new Error('disk full'));
    await t.render();

    await fireEvent.press(screen.getByRole('switch', { name: 'Only while charging' }));

    expect(await screen.findByText("Couldn't save that. Try again.")).toBeOnTheScreen();
    expect(screen.getByRole('switch', { name: 'Only while charging' })).not.toBeChecked();
  });
  it('LockedSyncSection_IosOldShowsFootnote', async () => {
    const t = await setup('ios');
    t.lockedSync.setContinuedSupported(false);
    await t.render();
    expect(
      await screen.findByText(
        'Transcribing while locked needs iOS 26 or later. Older iPhones sync when you open the app.',
      ),
    ).toBeOnTheScreen();
  });

  it('LockedSyncSection: When to transcribe is a read-only 56 dp row with the battery rule', async () => {
    const t = await setup();
    await t.render();
    expect(screen.getByText('When to transcribe')).toBeOnTheScreen();
    expect(screen.getByText('As soon as a recording stops')).toBeOnTheScreen();
    expect(screen.getByText('Right away')).toBeOnTheScreen();
  });

  it('WhenToTranscribeIsReadOnly', async () => {
    const t = await setup();
    await t.render();
    const before = t.lockedSyncSettings.get();
    await fireEvent.press(screen.getByText('When to transcribe'));
    await fireEvent.press(screen.getByText('Right away'));
    expect(screen.queryByRole('button', { name: /When to transcribe/ })).toBeNull();
    expect(t.lockedSyncSettings.get()).toEqual(before);
  });

  it('LockedRowIsRetitledAndStillWritesTheSameSetting', async () => {
    const t = await setup();
    await t.render();
    expect(screen.queryByText('Transcribe and upload')).toBeNull();
    expect(screen.getByText('While the phone is locked')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('switch', { name: 'While the phone is locked' }));
    expect(t.lockedSyncSettings.get().transcribeWhileLocked).toBe(false);
  });

  describe('Start while recording', () => {
    const switchName = 'Start while recording';
    const ready = () => screen.findByRole('switch', { name: switchName, disabled: false });

    it('StartWhileRecording_IsOffAtFirst', async () => {
      const t = await setup();
      await t.render();
      expect(await ready()).not.toBeChecked();
      expect(
        screen.getByText(
          'Results are ready sooner after you stop. Uses more battery while you record.',
        ),
      ).toBeOnTheScreen();
    });

    it('StartWhileRecording_WhenToggled_IsSaved', async () => {
      const t = await setup();
      await t.render();
      await fireEvent.press(await ready());
      expect(t.headStartSettings.get()).toEqual({ whileRecording: true });
      expect(screen.getByRole('switch', { name: switchName })).toBeChecked();
    });

    it('StartWhileRecording_WhenSaveFails_RollsBackWithAToast', async () => {
      const t = await setup();
      jest.spyOn(t.headStartSettings, 'set').mockRejectedValue(new Error('disk full'));
      await t.render();
      await fireEvent.press(await ready());
      expect(await screen.findByText("Couldn't save that. Try again.")).toBeOnTheScreen();
      expect(screen.getByRole('switch', { name: switchName })).not.toBeChecked();
    });

    it('StartWhileRecording_WithWhisper_IsDisabledAndSaysWhy', async () => {
      const t = await setup();
      await t.headStartSettings.set({ whileRecording: true });
      await t.models.select('whisper-small');
      await t.render();
      const toggle = await screen.findByRole('switch', { name: switchName });
      expect(toggle).toBeDisabled();
      expect(toggle).toBeChecked();
      expect(
        screen.getByText(/^Not available with .+\. Pick another speech model to use it\.$/),
      ).toBeOnTheScreen();
      expect(screen.getByText('As soon as a recording stops')).toBeOnTheScreen();

      await act(() => t.models.select('parakeet-tdt-0.6b-int8'));
      expect(screen.getByRole('switch', { name: switchName })).toBeEnabled();
      expect(screen.getByRole('switch', { name: switchName })).toBeChecked();
      expect(screen.queryByText(/Not available with/)).toBeNull();
    });

    it('StartWhileRecording_OnASmallPhone_SaysWhy', async () => {
      mockDevice.totalMemory = 4_000_000_000;
      const t = await setup();
      await t.render();
      expect(await screen.findByRole('switch', { name: switchName })).toBeDisabled();
      expect(screen.getByText("This phone doesn't have enough memory for it.")).toBeOnTheScreen();
    });

    it('StartWhileRecording_OnIphone_SaysOnTheScreen', async () => {
      const t = await setup('ios');
      await t.render();
      await ready();
      expect(
        screen.getByText(
          'Results are ready sooner after you stop. Works while ScribeWorks is on the screen.',
        ),
      ).toBeOnTheScreen();
    });

    it('StartWhileRecording_BeforeTheSavedValueIsRead_IsDisabledAndOff', async () => {
      const t = await setup();
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      await t.headStartSettings.set({ whileRecording: true });
      const slow = { ...t.headStartSettings, ready: gate };
      await renderWith(
        {
          lockedSyncSettings: t.lockedSyncSettings,
          lockedSync: t.lockedSync,
          headStartSettings: slow,
          models: t.models,
        },
        <WhenItRunsSection />,
      );
      const toggle = screen.getByRole('switch', { name: switchName });
      expect(toggle).toBeDisabled();
      expect(toggle).not.toBeChecked();
      await act(async () => release());
      expect(screen.getByRole('switch', { name: switchName })).toBeEnabled();
      expect(screen.getByRole('switch', { name: switchName })).toBeChecked();
    });

    it('WhenToTranscribe_FollowsTheSwitch', async () => {
      const t = await setup();
      await t.render();
      await ready();
      expect(screen.getByText('As soon as a recording stops')).toBeOnTheScreen();
      await fireEvent.press(await ready());
      expect(
        screen.getByText('Starts while you record, finishes after you stop'),
      ).toBeOnTheScreen();
      expect(screen.getByText('Right away')).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('switch', { name: switchName }));
      expect(screen.getByText('As soon as a recording stops')).toBeOnTheScreen();
    });

    it('WhenToTranscribe_LongText_WrapsInsteadOfBeingCut', async () => {
      const t = await setup();
      await t.render();
      await fireEvent.press(await ready());
      const text = screen.getByText('Starts while you record, finishes after you stop');
      expect(text.props.numberOfLines).toBeUndefined();
    });

    it('Search_FindsStartWhileRecording', async () => {
      const t = await setup();
      const entries = section.search.map((entry) => ({
        ...entry,
        group: 'processing' as const,
        section: 'when-it-runs' as const,
        path: 'Processing & upload',
      }));
      for (const query of ['while recording', 'faster', 'sooner', 'head start', 'chunks']) {
        expect(searchSettings(query, entries).map((e) => e.rowId)).toContain(
          'when-it-runs.while-recording',
        );
      }
      const Row = searchSettings('chunks', entries).find(
        (e) => e.rowId === 'when-it-runs.while-recording',
      )!.Row!;
      await t.render(<Row />);
      await fireEvent.press(await ready());
      expect(t.headStartSettings.get().whileRecording).toBe(true);
    });
  });
});
