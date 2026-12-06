import { fireEvent, render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { createFakeLockedSync } from '../../core/lockedSync/fakeLockedSync';
import { createFakeLockedSyncSettings } from '../../core/lockedSync/fakeLockedSyncSettings';
import { ServicesProvider } from '../../services/ServicesProvider';
import { settingsSectionTestIds } from '../screenTestIds';
import { LockedSyncSection } from './LockedSyncSection';

const platform = (os: 'android' | 'ios') =>
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });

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
    <ServicesProvider overrides={{ lockedSyncSettings, lockedSync }}>
      <LockedSyncSection />
    </ServicesProvider>,
  );
}

describe('LockedSyncSection', () => {
  it('LockedSyncSection_DefaultsOnOff', async () => {
    const t = await setup();
    await t.render();
    expect(screen.getByTestId(settingsSectionTestIds.lockedSync)).toBeOnTheScreen();
    expect(screen.getByText('WHILE THE PHONE IS LOCKED')).toBeOnTheScreen();
    expect(screen.getByLabelText('Transcribe and upload')).toHaveProp('on', true);
    expect(screen.getByLabelText('Only while charging')).toHaveProp('on', false);
  });

  it('LockedSyncSection_TogglesPersist', async () => {
    const t = await setup();
    await t.render();
    await fireEvent(screen.getByLabelText('Transcribe and upload'), 'valueChange', false);
    await fireEvent(screen.getByLabelText('Only while charging'), 'valueChange', true);
    expect(t.lockedSyncSettings.get()).toEqual({
      transcribeWhileLocked: false,
      onlyWhileCharging: true,
    });
    expect(screen.getByLabelText('Transcribe and upload')).toHaveProp('on', false);
    expect(screen.getByLabelText('Only while charging')).toHaveProp('on', true);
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
    await fireEvent.press(screen.getByLabelText('Lock-screen card'));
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
});
