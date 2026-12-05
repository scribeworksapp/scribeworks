import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { DeviceSourcesRegistry, DiscoveredDevice } from '../../core/sources/DeviceSource';
import {
  createFakeDeviceDiscovery,
  createFakeDeviceSources,
} from '../../core/sources/fakeDeviceSources';
import { PlaudBadLoginError } from '../../plaud/unlock/plaudErrors';
import { ServicesProvider } from '../../services/ServicesProvider';
import { PlaudConnectScreen } from './PlaudConnectScreen';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));

// Joel's Note Pro (decision D27).
const notePro: DiscoveredDevice = {
  sourceKind: 'plaud',
  id: 'F9:2D:E8:64:05:BD',
  name: 'Plaud Note Pro',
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
  await fireEvent.press(await screen.findByText('Sign in to Plaud to unlock'));
  await fireEvent.changeText(screen.getByLabelText('Plaud email'), 'joel@example.com');
  await fireEvent.changeText(screen.getByLabelText('Plaud password'), password);
  await fireEvent.press(screen.getByText('Unlock'));
}

describe('connect', () => {
  it('scan, unlock, then listed', async () => {
    const deviceSources = await setup([notePro]);
    await fireEvent.press(await screen.findByText('Plaud Note Pro'));
    expect(screen.getByText('Protocol 20: supported')).toBeOnTheScreen();

    await signIn('hunter2');

    await waitFor(() => expect(screen.getByText('Connected')).toBeOnTheScreen());
    expect(deviceSources.list().map((s) => [s.id, s.unlocked])).toEqual([[notePro.id, true]]);
    await fireEvent.press(screen.getByText('Open Plaud Note Pro'));
    expect(mockPush).toHaveBeenCalledWith(`/plaud/${notePro.id}`);
  });

  it('protocol 30 explains unsupported', async () => {
    const deviceSources = await setup([{ ...notePro, protocolVersion: 30 }]);
    await fireEvent.press(await screen.findByText('Plaud Note Pro'));

    expect(screen.getByText("This firmware isn't supported yet")).toBeOnTheScreen();
    expect(screen.queryByText('Sign in to Plaud to unlock')).toBeNull();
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
    await fireEvent.press(await screen.findByText('Plaud Note Pro'));

    await signIn('wrong');

    expect(await screen.findByText('Plaud rejected that email or password.')).toBeOnTheScreen();
    expect(screen.queryByText('Connected')).toBeNull();
  });

  it('an already connected device is listed as Connected', async () => {
    const deviceSources = createFakeDeviceSources();
    await deviceSources.add(notePro).unlock({ email: 'a', password: 'b' });
    await setup([notePro], deviceSources);

    expect(await screen.findByText('Connected')).toBeOnTheScreen();
  });
});
