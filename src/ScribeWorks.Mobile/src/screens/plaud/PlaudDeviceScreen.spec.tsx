import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { createFakeNearbyDevicesStore } from '../../core/devices/fakeNearbyDevicesStore';
import type { DiscoveredDevice } from '../../core/sources/DeviceSource';
import {
  createFakeDeviceSource,
  createFakeDeviceSources,
} from '../../core/sources/fakeDeviceSources';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../theme';
import { PlaudDeviceScreen } from './PlaudDeviceScreen';

const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  // The real Stack.Screen hands its options to the navigator; here the title and the header's right side render in place.
  Stack: {
    Screen: ({
      options,
    }: {
      options?: { title?: string; headerRight?: () => React.ReactNode };
    }) => {
      const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
      return (
        <>
          <Text>{options?.title}</Text>
          {options?.headerRight?.()}
        </>
      );
    },
  },
  useRouter: () => ({ back: mockBack, push: jest.fn() }),
  useLocalSearchParams: () => ({ id: 'F9:2D:E8:64:05:BD' }),
}));

// Joel's Note Pro (decision D27).
const notePro: DiscoveredDevice = {
  sourceKind: 'plaud',
  id: 'F9:2D:E8:64:05:BD',
  name: 'Voice recorder',
  protocolVersion: 20,
};

async function setup() {
  const deviceSources = createFakeDeviceSources();
  const source = deviceSources.add(notePro);
  await source.unlock({ email: 'joel@example.com', password: 'x' });
  await render(
    <ToastProvider>
      <ServicesProvider
        overrides={{
          deviceSources,
          nearbyDevices: createFakeNearbyDevicesStore([
            {
              sourceKind: 'plaud',
              id: notePro.id,
              name: notePro.name,
              batteryPct: 64,
              newCount: 0,
              state: 'idle',
              progress: 0,
            },
          ]),
        }}
      >
        <PlaudDeviceScreen />
      </ServicesProvider>
    </ToastProvider>,
  );
  await screen.findByText('Voice recorder');
  return { deviceSources, source };
}

describe('device', () => {
  it('PlaudDeviceScreen: a copy switch rolls back with a toast when the save fails', async () => {
    const { source } = await setup();
    jest.spyOn(source, 'setSettings').mockRejectedValueOnce(new Error('offline'));

    await fireEvent.press(screen.getByLabelText('Copy in the background'));

    expect(await screen.findByText("Couldn't save that. Try again.")).toBeOnTheScreen();
    await waitFor(() => expect(screen.getByLabelText('Copy in the background')).toBeChecked());
    expect(source.settings().backgroundCopy).toBe(true);
  });

  it('never shows the word Plaud', async () => {
    await setup();
    await fireEvent.press(screen.getByLabelText('More'));

    expect(screen.queryByText(/plaud/i)).toBeNull();
    expect(screen.queryByLabelText(/plaud/i)).toBeNull();
  });

  it('delete after copy defaults off', async () => {
    const { source } = await setup();

    expect(screen.getByLabelText('Delete from device after copy')).not.toBeChecked();
    expect(source.settings().deleteAfterCopy).toBe(false);
    expect(screen.getByText('Battery 64%')).toBeOnTheScreen();
  });

  it('background copy switch saves', async () => {
    const { source } = await setup();
    expect(screen.getByLabelText('Copy in the background')).toBeChecked();

    await fireEvent.press(screen.getByLabelText('Copy in the background'));

    await waitFor(() => expect(source.settings().backgroundCopy).toBe(false));
    expect(screen.getByLabelText('Copy in the background')).not.toBeChecked();
  });

  it('PlaudDeviceScreen: Forget is in the shared sheet and asks first', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { deviceSources } = await setup();

    expect(screen.queryByText('Forget')).toBeNull();
    await fireEvent.press(screen.getByLabelText('More'));
    await fireEvent.press(screen.getByText('Forget'));
    expect(deviceSources.get(notePro.id)).toBeDefined();
    const buttons = alert.mock.calls[0][2] ?? [];
    buttons.find((b) => b.text === 'Forget')?.onPress?.();

    await waitFor(() => expect(deviceSources.get(notePro.id)).toBeUndefined());
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
  });

  it('shows durations zero-padded and a check on copied rows', async () => {
    const source = createFakeDeviceSource(
      notePro,
      [
        {
          externalId: 'a',
          recordedAt: '2026-12-04T16:40:00+07:00',
          durationMs: 411_000,
          sizeBytes: 3_100_000,
          copied: false,
        },
        {
          externalId: 'b',
          recordedAt: '2026-12-04T14:00:00+07:00',
          durationMs: 3_523_000,
          sizeBytes: 9_000_000,
          copied: true,
        },
      ],
      {},
    );
    await source.unlock({ email: 'joel@example.com', password: 'x' });
    const deviceSources = { ...createFakeDeviceSources(), get: () => source };
    await render(
      <ToastProvider>
        <ServicesProvider overrides={{ deviceSources }}>
          <PlaudDeviceScreen />
        </ServicesProvider>
      </ToastProvider>,
    );

    expect(await screen.findByText('06:51 · 3.1 MB')).toBeOnTheScreen();
    expect(screen.getByText('58:43')).toBeOnTheScreen();
    expect(screen.getByTestId('copied-pill')).toBeOnTheScreen();
  });
});
