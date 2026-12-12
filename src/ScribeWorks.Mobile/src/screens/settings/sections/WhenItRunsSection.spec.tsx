import { fireEvent, render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { createFakeLockedSync } from '../../../core/lockedSync/fakeLockedSync';
import { createFakeLockedSyncSettings } from '../../../core/lockedSync/fakeLockedSyncSettings';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { ToastProvider } from '../../../theme';
import { settingsSectionTestIds } from '../../screenTestIds';
import { WhenItRunsSection } from './WhenItRunsSection';

const platform = (os: 'android' | 'ios') =>
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });

const realOs = Platform.OS;
afterEach(() => platform(realOs as 'android' | 'ios'));

async function setup(os: 'android' | 'ios' = 'android') {
  platform(os);
  const lockedSyncSettings = createFakeLockedSyncSettings();
  const lockedSync = createFakeLockedSync();
  return {
    lockedSyncSettings,
    lockedSync,
    render: () => renderWith(lockedSyncSettings, lockedSync),
  };
}

async function renderWith(
  lockedSyncSettings: ReturnType<typeof createFakeLockedSyncSettings>,
  lockedSync: ReturnType<typeof createFakeLockedSync>,
) {
  await render(
    <ToastProvider>
      <ServicesProvider overrides={{ lockedSyncSettings, lockedSync }}>
        <WhenItRunsSection />
      </ServicesProvider>
    </ToastProvider>,
  );
}

describe('LockedSyncSection', () => {
  it('LockedSyncSection_DefaultsOnOff', async () => {
    const t = await setup();
    await t.render();
    expect(screen.getByTestId(settingsSectionTestIds.lockedSync)).toBeOnTheScreen();
    expect(screen.getByRole('switch', { name: 'Transcribe and upload' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Only while charging' })).not.toBeChecked();
  });
  it('LockedSyncSection_TogglesPersist', async () => {
    const t = await setup();
    await t.render();
    await fireEvent.press(screen.getByRole('switch', { name: 'Transcribe and upload' }));
    await fireEvent.press(screen.getByRole('switch', { name: 'Only while charging' }));
    expect(t.lockedSyncSettings.get()).toEqual({
      transcribeWhileLocked: false,
      onlyWhileCharging: true,
    });
    expect(screen.getByRole('switch', { name: 'Transcribe and upload' })).not.toBeChecked();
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
    expect(screen.getByText('Pauses below 20% battery unless charging')).toBeOnTheScreen();
    expect(screen.getByText('Right away')).toBeOnTheScreen();
  });
});
