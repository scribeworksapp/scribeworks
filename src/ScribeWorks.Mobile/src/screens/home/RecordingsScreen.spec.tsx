import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { NearbyDevice } from '../../core/devices/NearbyDevicesStore';
import { createFakeNearbyDevicesStore } from '../../core/devices/fakeNearbyDevicesStore';
import { createFakeRecordingsRepo } from '../../core/recordings/fakeRecordingsRepo';
import type { NewRecording, RecordingsRepo } from '../../core/recordings/RecordingsRepo';
import { ServicesProvider } from '../../services/ServicesProvider';
import { RecordingsScreen } from './RecordingsScreen';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));

const base: NewRecording = {
  sourceKind: 'plaud',
  sourceName: 'Plaud',
  externalId: 'x',
  title: 't',
  recordedAt: '2026-12-05T07:15:00+07:00',
  durationMs: 1084000,
  audioUri: null,
  mimeType: 'audio/mp4',
};

const device: NearbyDevice = {
  sourceKind: 'plaud',
  id: 'p1',
  name: 'Plaud NOTE',
  batteryPct: 64,
  newCount: 3,
  state: 'idle',
  progress: 0,
};

async function renderHome(repo: RecordingsRepo, devices: NearbyDevice[] = []) {
  await render(
    <ServicesProvider overrides={{ repo, nearbyDevices: createFakeNearbyDevicesStore(devices) }}>
      <RecordingsScreen />
    </ServicesProvider>,
  );
}

describe('home', () => {
  beforeEach(() => mockPush.mockClear());

  it('lists recordings newest first with state pills', async () => {
    const repo = createFakeRecordingsRepo();
    await repo.add({
      ...base,
      externalId: 'a',
      title: 'Older',
      recordedAt: '2026-12-04T08:00:00+07:00',
    });
    const { recording } = await repo.add({ ...base, externalId: 'b', title: 'Newer' });
    await repo.update(recording.id, { stage: 'transcribing', progress: 0.63 });

    await renderHome(repo);

    const titles = await screen.findAllByText(/Older|Newer/);
    expect(titles.map((t) => t.props.children)).toEqual(['Newer', 'Older']);
    expect(screen.getByText('Transcribing 63%')).toBeOnTheScreen();
    expect(screen.getByText('Queued')).toBeOnTheScreen();
  });

  it('source chip filters', async () => {
    const repo = createFakeRecordingsRepo();
    await repo.add({ ...base, externalId: 'a', title: 'From plaud' });
    await repo.add({
      ...base,
      sourceKind: 'mic',
      sourceName: 'Phone mic',
      externalId: 'b',
      title: 'From mic',
    });
    await renderHome(repo);
    await screen.findByText('From plaud');

    await fireEvent.press(screen.getByText('Phone mic 1'));

    await waitFor(() => expect(screen.queryByText('From plaud')).toBeNull());
    expect(screen.getByText('From mic')).toBeOnTheScreen();
  });

  it('device card shows when nearby', async () => {
    await renderHome(createFakeRecordingsRepo(), [device]);

    await fireEvent.press(await screen.findByText('Plaud NOTE nearby'));

    expect(screen.getByText(/3 new recordings · battery 64%/)).toBeOnTheScreen();
    expect(mockPush).toHaveBeenCalledWith('/plaud/p1');
  });

  it('home: no device card without a device', async () => {
    await renderHome(createFakeRecordingsRepo());

    await screen.findByTestId('home-empty');
    expect(screen.queryByText(/nearby/)).toBeNull();
  });

  it('empty state points to record and sources', async () => {
    await renderHome(createFakeRecordingsRepo());

    expect(await screen.findByText(/Tap Record/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Open Sources'));
    expect(mockPush).toHaveBeenCalledWith('/sources');
    await fireEvent.press(screen.getByLabelText('Record'));
    expect(mockPush).toHaveBeenCalledWith('/record');
  });

  it('failed row shows reason', async () => {
    const repo = createFakeRecordingsRepo();
    const { recording } = await repo.add(base);
    await repo.update(recording.id, {
      stage: 'failed',
      error: { stage: 'upload', message: 'Server unreachable' },
    });

    await renderHome(repo);

    expect(await screen.findByText('Server unreachable')).toBeOnTheScreen();
    expect(screen.getByText('Failed')).toBeOnTheScreen();
  });
});
