import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { DeviceSourcesRegistry, DiscoveredDevice } from '../../core/sources/DeviceSource';
import {
  createFakeDeviceDiscovery,
  createFakeDeviceSources,
} from '../../core/sources/fakeDeviceSources';
import { requestBluetoothAccess } from '../../plaud/ble/bluetoothAccess';
import { PlaudBadLoginError } from '../../plaud/unlock/plaudErrors';
import { ServicesProvider } from '../../services/ServicesProvider';
import { PlaudConnectScreen } from './PlaudConnectScreen';

jest.mock('../../plaud/ble/bluetoothAccess', () => ({
  requestBluetoothAccess: jest.fn(async () => ({ granted: true })),
}));

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));

// Joel's Note Pro (decision D27).
const notePro: DiscoveredDevice = {
  sourceKind: 'plaud',
  id: 'F9:2D:E8:64:05:BD',
  name: 'Voice recorder',
  protocolVersion: 20,
};

async function setup(found: DiscoveredDevice[], deviceSources = createFakeDeviceSources()) {
  await render(
    <ServicesProvider
      overrides={{ deviceDiscovery: createFakeDeviceDiscovery(found), deviceSources }}
    >
      <PlaudConnectScreen />
    </ServicesProvider>,
  );
  return deviceSources;
}

async function signIn(password: string) {
  await fireEvent.press(await screen.findByText('Sign in to unlock'));
  await fireEvent.changeText(screen.getByLabelText('Recorder account email'), 'joel@example.com');
  await fireEvent.changeText(screen.getByLabelText('Recorder account password'), password);
  await fireEvent.press(screen.getByText('Sign in to unlock'));
}

describe('ble permission', () => {
  it('ble permission: denied shows the message and does not scan', async () => {
    jest.mocked(requestBluetoothAccess).mockResolvedValueOnce({
      granted: false,
      message: 'Allow Bluetooth to find your voice recorder.',
    });
    const discovery = createFakeDeviceDiscovery([notePro]);
    const scan = jest.spyOn(discovery, 'scan');

    await render(
      <ServicesProvider overrides={{ deviceDiscovery: discovery }}>
        <PlaudConnectScreen />
      </ServicesProvider>,
    );

    expect(
      await screen.findByText('Allow Bluetooth to find your voice recorder.'),
    ).toBeOnTheScreen();
    expect(scan).not.toHaveBeenCalled();
    expect(screen.queryByText('Voice recorder')).toBeNull();
  });
});

describe('connect', () => {
  it('never shows the word Plaud', async () => {
    await setup([notePro]);
    await fireEvent.press(await screen.findByText('Voice recorder'));
    await fireEvent.press(await screen.findByText('Sign in to unlock'));

    expect(screen.queryByText(/plaud/i)).toBeNull();
    expect(screen.queryByLabelText(/plaud/i)).toBeNull();
    expect(screen.queryByPlaceholderText(/plaud/i)).toBeNull();
  });

  it('scan, unlock, then listed', async () => {
    const deviceSources = await setup([notePro]);
    await fireEvent.press(await screen.findByText('Voice recorder'));
    expect(screen.getByText('Protocol 20: supported')).toBeOnTheScreen();

    await signIn('hunter2');

    await waitFor(() => expect(screen.getByText('Connected')).toBeOnTheScreen());
    expect(deviceSources.list().map((s) => [s.id, s.unlocked])).toEqual([[notePro.id, true]]);
    await fireEvent.press(screen.getByText('Open Voice recorder'));
    expect(mockPush).toHaveBeenCalledWith(`/plaud/${notePro.id}`);
  });

  it('protocol 30 explains unsupported', async () => {
    const deviceSources = await setup([{ ...notePro, protocolVersion: 30 }]);
    await fireEvent.press(await screen.findByText('Voice recorder'));

    expect(screen.getByText("This firmware isn't supported yet")).toBeOnTheScreen();
    expect(screen.queryByText('Sign in to unlock')).toBeNull();
    expect(deviceSources.list()).toEqual([]);
  });

  it('bad login shows error', async () => {
    const real = createFakeDeviceSources();
    const deviceSources: DeviceSourcesRegistry = {
      ...real,
      add: (discovered) => ({
        ...real.add(discovered),
        unlock: () => Promise.reject(new PlaudBadLoginError()),
      }),
    };
    await setup([notePro], deviceSources);
    await fireEvent.press(await screen.findByText('Voice recorder'));

    await signIn('wrong');

    expect(
      await screen.findByText('The recorder account rejected that email or password.'),
    ).toBeOnTheScreen();
    expect(screen.queryByText('Connected')).toBeNull();
  });

  it('an already connected device is listed as Connected', async () => {
    const deviceSources = createFakeDeviceSources();
    await deviceSources.add(notePro).unlock({ email: 'a', password: 'b' });
    await setup([notePro], deviceSources);

    expect(await screen.findByText('Connected')).toBeOnTheScreen();
  });
});

describe('PlaudConnectScreen', () => {
  it('PlaudConnectScreen: Sign in to unlock is busy and ignores a second tap', async () => {
    const real = createFakeDeviceSources();
    let finish: () => void = () => undefined;
    const unlock = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const deviceSources: DeviceSourcesRegistry = {
      ...real,
      add: (discovered) => ({ ...real.add(discovered), unlock }),
    };
    await setup([notePro], deviceSources);
    await fireEvent.press(await screen.findByText('Voice recorder'));
    await fireEvent.press(await screen.findByText('Sign in to unlock'));
    await fireEvent.changeText(screen.getByLabelText('Recorder account email'), 'joel@example.com');
    await fireEvent.changeText(screen.getByLabelText('Recorder account password'), 'hunter2');

    const button = screen.getByRole('button', { name: 'Sign in to unlock' });
    await fireEvent.press(button);
    await fireEvent.press(button);

    expect(unlock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Unlocking\u2026' })).toBeOnTheScreen();
    await act(async () => finish());
  });
});

describe('stepper', () => {
  it('shows find and check as done, unlock as current and copy dim before unlock', async () => {
    await setup([notePro]);
    await fireEvent.press(await screen.findByText('Voice recorder'));

    expect(screen.getByTestId('step-find-circle-done')).toBeOnTheScreen();
    expect(screen.getByTestId('step-check-circle-done')).toBeOnTheScreen();
    expect(screen.getByTestId('step-unlock-circle-current')).toBeOnTheScreen();
    expect(screen.getByTestId('step-copy-circle-later')).toBeOnTheScreen();
    expect(screen.getByText('Copy recordings')).toBeOnTheScreen();
    expect(
      screen.getByText('Pick what to copy. New recordings copy after that.'),
    ).toBeOnTheScreen();
    expect(screen.queryByText('Open Voice recorder')).toBeNull();
  });

  it('drops the unlock step and activates copy once unlocked', async () => {
    await setup([notePro]);
    await fireEvent.press(await screen.findByText('Voice recorder'));
    await signIn('hunter2');

    expect(await screen.findByTestId('step-copy-circle-current')).toBeOnTheScreen();
    expect(screen.queryByTestId('step-unlock')).toBeNull();
  });

  it('shows no copy step for an unsupported protocol', async () => {
    await setup([{ ...notePro, protocolVersion: 30 }]);
    await fireEvent.press(await screen.findByText('Voice recorder'));

    expect(screen.queryByTestId('step-copy')).toBeNull();
  });
});

describe('device card', () => {
  it('shows the last 4 of the serial and the firmware', async () => {
    await setup([{ ...notePro, serial: '8810B30280253374', firmware: '1.7' }]);

    expect(await screen.findByText('SN ••••3374 · fw 1.7')).toBeOnTheScreen();
    expect(screen.queryByText('Protocol 20')).toBeNull();
  });

  it('falls back to the protocol when the advertisement has no serial', async () => {
    await setup([notePro]);

    expect(await screen.findByText('Protocol 20')).toBeOnTheScreen();
  });
});
