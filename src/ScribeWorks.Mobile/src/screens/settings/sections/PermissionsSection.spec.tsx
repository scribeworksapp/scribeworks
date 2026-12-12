import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { createFakePermissions } from '../../../core/permissions/fakePermissions';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { PermissionsSection } from './PermissionsSection';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return { useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]) };
});

async function show(permissions: ReturnType<typeof createFakePermissions>) {
  await render(
    <ServicesProvider overrides={{ permissions }}>
      <PermissionsSection />
    </ServicesProvider>,
  );
}

describe('PermissionsSection', () => {
  it('AllowAsksThenShowsAllowed', async () => {
    const permissions = createFakePermissions({ microphone: 'ask', background: 'ask' });
    await show(permissions);
    await fireEvent.press(await screen.findByTestId('permission-allow-microphone'));

    expect(await screen.findByLabelText('Microphone: Allowed')).toBeOnTheScreen();
    expect(screen.queryByTestId('permission-allow-microphone')).toBeNull();
    expect(screen.getByTestId('permission-allow-background')).toBeOnTheScreen();
    expect(await permissions.state('microphone')).toBe('allowed');
  });

  it('WhatEachPermissionCostsIsNeverCut', async () => {
    await show(createFakePermissions({ microphone: 'ask', background: 'ask' }));
    const text = await screen.findByText(/Uses more battery/);
    expect(text.props.numberOfLines).toBeUndefined();
  });

  it('RefusedForGoodShowsOpenSettings', async () => {
    const permissions = createFakePermissions({ notifications: 'ask' }, ['notifications']);
    await show(permissions);
    await fireEvent.press(await screen.findByTestId('permission-allow-notifications'));

    expect(await screen.findByLabelText('Notifications: Not allowed')).toBeOnTheScreen();
    expect(screen.getByText('Open settings')).toBeOnTheScreen();
    expect(screen.queryByTestId('permission-allow-notifications')).toBeNull();
  });

  it('OpenSettingsCallsThePermissionService', async () => {
    const permissions = createFakePermissions({ microphone: 'denied' });
    await show(permissions);
    await fireEvent.press(await screen.findByTestId('permission-open-settings-microphone'));

    expect(permissions.opened).toEqual(['microphone']);
  });

  it('IphoneHasNoBackgroundRow', async () => {
    await show(createFakePermissions({ background: 'unsupported' }));

    expect(await screen.findByText('Microphone')).toBeOnTheScreen();
    expect(screen.getByText('Notifications')).toBeOnTheScreen();
    expect(screen.queryByText('Run in the background')).toBeNull();
  });

  it('shows each row with what it is for', async () => {
    await show(createFakePermissions({ background: 'ask' }));

    expect(await screen.findByText("To record. Only while you're recording.")).toBeOnTheScreen();
    expect(
      screen.getByText(
        'Shows a recording on the lock screen, and while transcribing when the phone is locked',
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByText('So transcribing finishes while the phone is locked. Uses more battery.'),
    ).toBeOnTheScreen();
  });

  it('reads again when the app returns to the front', async () => {
    let handler: (state: string) => void = () => undefined;
    const sub = { remove: jest.fn() };
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_t, h) => {
      handler = h as (state: string) => void;
      return sub as never;
    });
    const permissions = createFakePermissions({ microphone: 'denied' });
    await show(permissions);
    expect(await screen.findByLabelText('Microphone: Not allowed')).toBeOnTheScreen();

    // The person allowed it in the system's settings.
    const read = jest.spyOn(permissions, 'state').mockResolvedValue('allowed');
    await act(async () => handler('active'));

    expect(await screen.findByLabelText('Microphone: Allowed')).toBeOnTheScreen();
    expect(read).toHaveBeenCalled();
    jest.restoreAllMocks();
  });
});
