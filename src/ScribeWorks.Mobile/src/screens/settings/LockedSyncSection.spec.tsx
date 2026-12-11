import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState, Platform } from 'react-native';
import { createFakeLockedSync } from '../../core/lockedSync/fakeLockedSync';
import { createFakeLockedSyncSettings } from '../../core/lockedSync/fakeLockedSyncSettings';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../theme';
import { settingsSectionTestIds } from '../screenTestIds';
import { LockedSyncSection } from './LockedSyncSection';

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
        <LockedSyncSection />
      </ServicesProvider>
    </ToastProvider>,
  );
}

describe('LockedSyncSection', () => {
  it('LockedSyncSection_DefaultsOnOff', async () => {
    const t = await setup();
    await t.render();
    expect(screen.getByTestId(settingsSectionTestIds.lockedSync)).toBeOnTheScreen();
    expect(screen.getByText('WHILE THE PHONE IS LOCKED')).toBeOnTheScreen();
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

  it('LockedSyncSection_CardRowOnShowsOn', async () => {
    const t = await setup();
    t.lockedSync.setCardAllowed(true);
    await t.render();
    expect(await screen.findByText('On')).toBeOnTheScreen();
    expect(screen.queryByText('Off')).toBeNull();
  });

  it('LockedSyncSection_CardRowOffOpensSettings', async () => {
    const t = await setup();
    t.lockedSync.setCardAllowed(false);
    await t.render();
    expect(await screen.findByText('Off')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Lock-screen card'));
    expect(t.lockedSync.calls).toContainEqual({ method: 'openCardSettings' });
  });

  it('LockedSyncSection_AndroidSaysNotifications', async () => {
    const t = await setup('android');
    await t.render();
    expect(await screen.findByText(/^Notifications are on/)).toBeOnTheScreen();
    expect(screen.queryByText(/Live Activities/)).toBeNull();
    expect(screen.queryByText(/needs iOS 26/)).toBeNull();
  });

  it('LockedSyncSection_IosSaysLiveActivities', async () => {
    const t = await setup('ios');
    t.lockedSync.setContinuedSupported(true);
    await t.render();
    expect(await screen.findByText(/^Live Activities are on/)).toBeOnTheScreen();
    expect(screen.queryByText(/needs iOS 26/)).toBeNull();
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

  it('LockedSyncSection_CardRowRefreshesWhenAppBecomesActive', async () => {
    const t = await setup();
    t.lockedSync.setCardAllowed(false);
    let onChange: (state: string) => void = () => undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
      onChange = listener as (state: string) => void;
      return { remove: () => undefined };
    });
    await t.render();
    expect(await screen.findByText('Off')).toBeOnTheScreen();
    t.lockedSync.setCardAllowed(true);
    await act(async () => onChange('active'));
    expect(await screen.findByText('On')).toBeOnTheScreen();
    await screen.unmount();
  });

  it('LockedSyncSection_CardRowNeutralBeforeFirstRead', async () => {
    const t = await setup();
    let settle: (allowed: boolean) => void = () => undefined;
    jest.spyOn(t.lockedSync, 'cardAllowed').mockReturnValue(new Promise((r) => (settle = r)));
    await t.render();
    expect(screen.queryByText('On')).toBeNull();
    expect(screen.queryByText('Off')).toBeNull();
    expect(screen.queryByText(/are (on|off)/)).toBeNull();
    await act(async () => settle(true));
    expect(await screen.findByText('On')).toBeOnTheScreen();
  });
});
