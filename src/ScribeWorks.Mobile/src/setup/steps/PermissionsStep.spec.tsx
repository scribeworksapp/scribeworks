import { fireEvent, render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { createFakePermissions } from '../../core/permissions/fakePermissions';
import { PermissionsSection } from '../../screens/settings/sections/PermissionsSection';
import { ServicesProvider } from '../../services/ServicesProvider';
import { wizardTestIds } from '../WizardFrame';
import { PermissionsStep } from './PermissionsStep';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return { useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]) };
});

const os = (value: 'android' | 'ios') =>
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => value });
const realOs = Platform.OS;
afterEach(() => os(realOs as 'android' | 'ios'));

function props() {
  return { mode: 'first' as const, next: jest.fn(), skip: jest.fn(), close: jest.fn() };
}

async function showStep(permissions: ReturnType<typeof createFakePermissions>, p = props()) {
  await render(
    <ServicesProvider overrides={{ permissions }}>
      <PermissionsStep {...p} />
    </ServicesProvider>,
  );
  return p;
}

describe('PermissionsStep', () => {
  it('draws the heading, the intro and the section, and points to Settings', async () => {
    os('android');
    await showStep(createFakePermissions({ microphone: 'ask' }));

    expect(screen.getByText('Let ScribeWorks record and finish the work')).toBeOnTheScreen();
    expect(
      screen.getByText("Android asks you about each one. Here's what each is for first."),
    ).toBeOnTheScreen();
    expect(await screen.findByTestId('permission-allow-microphone')).toBeOnTheScreen();
    expect(
      screen.getByText('You can change these later in Settings › Recording'),
    ).toBeOnTheScreen();
  });

  it('IphoneHasNoBackgroundRow: iOS wording and no background row', async () => {
    os('ios');
    await showStep(createFakePermissions({ background: 'unsupported' }));

    expect(
      screen.getByText("iOS asks you about each one. Here's what each is for first."),
    ).toBeOnTheScreen();
    expect(await screen.findByText('Notifications')).toBeOnTheScreen();
    expect(screen.queryByText('Run in the background')).toBeNull();
  });

  it('NextWorksWithNothingAllowed', async () => {
    const p = await showStep(
      createFakePermissions({ microphone: 'denied', notifications: 'ask', background: 'ask' }),
    );
    await screen.findByText('Open settings');
    await fireEvent.press(screen.getByTestId(wizardTestIds.primary));
    expect(p.next).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByTestId(wizardTestIds.secondary));
    expect(p.skip).toHaveBeenCalledTimes(1);
  });

  it('StepAndSettingsShowTheSameStates', async () => {
    const make = () =>
      createFakePermissions({ microphone: 'denied', notifications: 'ask', background: 'allowed' });
    const settings = await render(
      <ServicesProvider overrides={{ permissions: make() }}>
        <PermissionsSection />
      </ServicesProvider>,
    );
    await screen.findByText('Open settings');
    const states = () =>
      [
        ...screen.queryAllByLabelText(/: (Allowed|Not allowed)$/),
        ...screen.queryAllByText(/^(Allow|Open settings)$/),
      ].length;
    const inSettings = states();
    await settings.unmount();

    await showStep(make());
    await screen.findByText('Open settings');
    expect(states()).toBe(inSettings);
    expect(screen.getByLabelText('Microphone: Not allowed')).toBeOnTheScreen();
    expect(screen.getByLabelText('Run in the background: Allowed')).toBeOnTheScreen();
    expect(screen.getByTestId('permission-allow-notifications')).toBeOnTheScreen();
  });
});
