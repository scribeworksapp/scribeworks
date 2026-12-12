import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import type { NearbyDevice } from '../../core/devices/NearbyDevicesStore';
import { createFakeNearbyDevicesStore } from '../../core/devices/fakeNearbyDevicesStore';
import { createFakeRecordingsRepo } from '../../core/recordings/fakeRecordingsRepo';
import type { NewRecording, RecordingsRepo } from '../../core/recordings/RecordingsRepo';
import type { ModelStore } from '../../core/transcribe/ModelStore';
import { createFakeModelStore } from '../../core/transcribe/fakeTranscribe';
import { createFakeDeviceSources } from '../../core/sources/fakeDeviceSources';
import { checkBluetoothAccess, requestBluetoothAccess } from '../../plaud/ble/bluetoothAccess';
import { ApiFailure, type RecordingsApi } from '../../core/upload/RecordingsApi';
import { createFakeRecordingsApi } from '../../core/upload/fakeUpload';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { ServicesProvider } from '../../services/ServicesProvider';
import { RecordingsScreen } from './RecordingsScreen';

jest.mock('../../plaud/ble/bluetoothAccess', () => ({
  checkBluetoothAccess: jest.fn(async () => ({ granted: true })),
  requestBluetoothAccess: jest.fn(async () => ({ granted: true })),
  onBluetoothGranted: jest.fn(() => jest.fn()),
}));

const mockPush = jest.fn();
// Bumping it re-runs every focus effect: the screen coming into focus again.
let mockFocusTick = 0;
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useRouter: () => ({ push: mockPush }),
    useLocalSearchParams: () => mockParams,
    useFocusEffect: (effect: () => void | (() => void)) =>
      useEffect(effect, [effect, mockFocusTick]),
  };
});

const base: NewRecording = {
  sourceKind: 'plaud',
  sourceName: 'Recorder',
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
  name: 'Voice recorder',
  batteryPct: 64,
  newCount: 3,
  state: 'idle',
  progress: 0,
};

const noon = () => new Date('2026-12-05T12:00:00+07:00');

async function renderHome(
  repo: RecordingsRepo,
  devices: NearbyDevice[] = [],
  models: ModelStore = createFakeModelStore(),
) {
  await render(
    <ServicesProvider
      overrides={{ repo, models, nearbyDevices: createFakeNearbyDevicesStore(devices) }}
    >
      <RecordingsScreen now={noon} />
    </ServicesProvider>,
  );
}

describe('home bluetooth card', () => {
  const plaud = { sourceKind: 'plaud', id: 'p1', name: 'Voice recorder' } as const;

  async function renderPaired() {
    const deviceSources = createFakeDeviceSources();
    deviceSources.add(plaud);
    await render(
      <ServicesProvider overrides={{ repo: createFakeRecordingsRepo(), deviceSources }}>
        <RecordingsScreen />
      </ServicesProvider>,
    );
  }

  it('asks for Bluetooth from the card and shows the message when denied', async () => {
    jest.mocked(checkBluetoothAccess).mockResolvedValueOnce({ granted: false, message: 'm' });
    jest
      .mocked(requestBluetoothAccess)
      .mockResolvedValueOnce({ granted: false, message: 'Allow it.' });
    await renderPaired();

    await fireEvent.press(await screen.findByTestId('bluetooth-card'));

    expect(await screen.findByText('Allow it.')).toBeOnTheScreen();
  });

  it('has no card when Bluetooth is allowed', async () => {
    await renderPaired();
    await waitFor(() => expect(checkBluetoothAccess).toHaveBeenCalled());

    expect(screen.queryByTestId('bluetooth-card')).toBeNull();
  });
});

describe('home recorder cards', () => {
  const pair = (...ids: string[]) => {
    const deviceSources = createFakeDeviceSources();
    ids.forEach((id) => deviceSources.add({ sourceKind: 'plaud', id, name: `Recorder ${id}` }));
    return deviceSources;
  };
  const renderWith = async (deviceSources: ReturnType<typeof pair>, devices: NearbyDevice[]) =>
    render(
      <ServicesProvider
        overrides={{
          repo: createFakeRecordingsRepo(),
          deviceSources,
          nearbyDevices: createFakeNearbyDevicesStore(devices),
        }}
      >
        <RecordingsScreen now={noon} />
      </ServicesProvider>,
    );

  it('shows a paired recorder that is not nearby, and a tap opens it', async () => {
    await renderWith(pair('p1'), []);

    expect(await screen.findByText('Recorder p1')).toBeOnTheScreen();
    expect(screen.getByText("Not nearby · copies when it's in range")).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('device-card-p1'));
    expect(mockPush).toHaveBeenCalledWith('/plaud/p1');
  });

  it('says only Not nearby when its background copy is off', async () => {
    const deviceSources = pair('p1');
    await deviceSources.get('p1')!.setSettings({ backgroundCopy: false });
    await renderWith(deviceSources, []);

    expect(await screen.findByText('Not nearby')).toBeOnTheScreen();
  });

  it('turns into the nearby card in place and keeps the order', async () => {
    await renderWith(pair('p1', 'p2'), [{ ...device, id: 'p2', name: 'Recorder p2' }]);

    expect(await screen.findByText('Recorder p2 nearby')).toBeOnTheScreen();
    const order = screen.getAllByTestId(/^device-card-/).map((c) => c.props.testID);
    expect(order).toEqual(['device-card-p1', 'device-card-p2']);
  });

  it('keeps a nearby recorder that is not paired as it was', async () => {
    await renderWith(pair(), [device]);

    expect(await screen.findByText('Voice recorder nearby')).toBeOnTheScreen();
  });

  it('shows no Not nearby card while the Bluetooth card asks', async () => {
    jest.mocked(checkBluetoothAccess).mockResolvedValueOnce({ granted: false, message: 'm' });
    await renderWith(pair('p1'), []);

    expect(await screen.findByTestId('bluetooth-card')).toBeOnTheScreen();
    await waitFor(() => expect(screen.queryByTestId('device-card-p1')).toBeNull());
  });
});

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

  it('a recording finding speakers shows Finding speakers with its own percent', async () => {
    const repo = createFakeRecordingsRepo();
    const { recording } = await repo.add({ ...base, externalId: 'd', title: 'Weekly planning' });
    await repo.update(recording.id, { stage: 'diarizing', progress: 0.4 });

    await renderHome(repo);

    expect(await screen.findByText('Finding speakers 40%')).toBeOnTheScreen();
  });

  it('source chip filters', async () => {
    const repo = createFakeRecordingsRepo();
    await repo.add({ ...base, externalId: 'a', title: 'From recorder' });
    await repo.add({
      ...base,
      sourceKind: 'mic',
      sourceName: 'Phone mic',
      externalId: 'b',
      title: 'From mic',
    });
    await renderHome(repo);
    await screen.findByText('From recorder');

    await fireEvent.press(screen.getByText('Phone mic 1'));

    await waitFor(() => expect(screen.queryByText('From recorder')).toBeNull());
    expect(screen.getByText('From mic')).toBeOnTheScreen();
  });

  it('device card shows when nearby', async () => {
    await renderHome(createFakeRecordingsRepo(), [device]);

    await fireEvent.press(await screen.findByText('Voice recorder nearby'));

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
    // states-light.png: a failed upload reads "Upload failed" (it said "Failed" before).
    expect(screen.getByText('Upload failed')).toBeOnTheScreen();
  });

  it('a recording waiting for the Whisper model says so, not Transcribing or Queued', async () => {
    const models: ModelStore = {
      ...createFakeModelStore(),
      state: () => ({ status: 'missing', progress: 0 }),
    };
    const repo = createFakeRecordingsRepo();
    const first = await repo.add({ ...base, externalId: 'a', title: 'First' });
    await repo.update(first.recording.id, { stage: 'transcribing', progress: 0 });
    await repo.add({ ...base, externalId: 'b', title: 'Second' });

    await renderHome(repo, [], models);

    await screen.findByText('First');
    expect(screen.getAllByText('Waiting for model')).toHaveLength(2);
    expect(screen.queryByText(/Transcribing|Queued/)).toBeNull();
  });

  it('groups rows under TODAY and THIS WEEK, with the weekday on older rows', async () => {
    const repo = createFakeRecordingsRepo();
    await repo.add({ ...base, externalId: 'a', title: 'Now' });
    await repo.add({
      ...base,
      externalId: 'b',
      title: 'Earlier',
      recordedAt: '2026-12-02T12:44:00+07:00',
    });

    await renderHome(repo);

    expect(await screen.findByText('TODAY')).toBeOnTheScreen();
    expect(screen.getByText('THIS WEEK')).toBeOnTheScreen();
    expect(screen.getByText('Recorder · Wed · 12:44 · 18:04')).toBeOnTheScreen();
    expect(screen.getByText('Recorder · 07:15 · 18:04')).toBeOnTheScreen();
  });
});

describe('home search', () => {
  async function seeded() {
    const repo = createFakeRecordingsRepo();
    await repo.add({ ...base, externalId: 'a', title: 'Design review' });
    await repo.add({
      ...base,
      externalId: 'b',
      title: 'Voice note',
      sourceKind: 'mic',
      sourceName: 'Phone mic',
    });
    await repo.add({ ...base, externalId: 'c', title: 'Design sync' });
    await renderHome(repo);
    await screen.findByText('Design review');
  }

  it('filters by title as you type, ignoring case', async () => {
    await seeded();
    await fireEvent.press(screen.getByTestId('search-open'));
    await fireEvent.changeText(screen.getByTestId('search-input'), 'DESIGN');

    expect(screen.getByText('Design review')).toBeOnTheScreen();
    expect(screen.getByText('Design sync')).toBeOnTheScreen();
    expect(screen.queryByText('Voice note')).toBeNull();
  });

  it('works together with the active source chip', async () => {
    await seeded();
    await fireEvent.press(screen.getByText('Phone mic 1'));
    await fireEvent.press(screen.getByTestId('search-open'));
    await fireEvent.changeText(screen.getByTestId('search-input'), 'design');

    expect(screen.getByText('No recordings match')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByTestId('search-input'), 'voice');
    expect(screen.getByText('Voice note')).toBeOnTheScreen();
  });

  it('shows the empty-result state when nothing matches', async () => {
    await seeded();
    await fireEvent.press(screen.getByTestId('search-open'));
    await fireEvent.changeText(screen.getByTestId('search-input'), 'zzz');

    expect(screen.getByTestId('home-no-match')).toBeOnTheScreen();
  });

  it('clears the query with the clear button and restores the list', async () => {
    await seeded();
    await fireEvent.press(screen.getByTestId('search-open'));
    await fireEvent.changeText(screen.getByTestId('search-input'), 'voice');
    await fireEvent.press(screen.getByTestId('search-clear'));

    expect(screen.getByText('Design review')).toBeOnTheScreen();
    expect(screen.getByText('Voice note')).toBeOnTheScreen();
  });

  it('closing search restores the list and the heading', async () => {
    await seeded();
    await fireEvent.press(screen.getByTestId('search-open'));
    await fireEvent.changeText(screen.getByTestId('search-input'), 'voice');
    await fireEvent.press(screen.getByTestId('search-close'));

    expect(screen.getByText('Recordings')).toBeOnTheScreen();
    expect(screen.getByText('Design review')).toBeOnTheScreen();
    expect(screen.queryByTestId('search-input')).toBeNull();
  });
});

describe('home shared chip', () => {
  const session = createFakeSessionStore({
    serverUrl: 'https://scribe.example.com',
    secret: 'swd_secret',
    deviceId: 'd1',
    me: { signedIn: true, state: 'approved' } as never,
  });
  const renderWith = async (api: RecordingsApi) => {
    const repo = createFakeRecordingsRepo();
    await repo.add({ ...base, externalId: 'a', title: 'Mine' });
    const tree = () => (
      <ServicesProvider overrides={{ repo, api, session }}>
        <RecordingsScreen now={noon} />
      </ServicesProvider>
    );
    const view = await render(tree());
    return {
      refocus: async () => {
        mockFocusTick += 1;
        await view.rerender(tree());
      },
    };
  };

  it('has no Shared chip when nothing is shared', async () => {
    const api = createFakeRecordingsApi();
    const page = await api.listShared();
    api.listShared = async () => ({
      ...page,
      rows: [],
      counts: { ...page.counts, sharedWithMe: 0 },
    });
    const listed = jest.spyOn(api, 'listShared');
    await renderWith(api);

    await screen.findByText('Mine');
    await waitFor(() => expect(listed).toHaveBeenCalled());
    await listed.mock.results[0].value;
    expect(screen.queryByText(/^Shared/)).toBeNull();
  });

  it('opens with the Shared chip on when the route says shared=1', async () => {
    mockParams = { shared: '1' };
    try {
      await renderWith(createFakeRecordingsApi());
      expect(await screen.findByText('Mia Chen · 2 Dec 2026, 09:05 · 3:41')).toBeTruthy();
      expect(screen.queryByText('Mine')).toBeNull();
    } finally {
      mockParams = {};
    }
  });

  it('lists others rows with owner and pill, and a row opens the shared recording', async () => {
    await renderWith(createFakeRecordingsApi());

    await fireEvent.press(await screen.findByText(/^Shared \d/));
    expect(await screen.findByText('Mia Chen · 2 Dec 2026, 09:05 · 3:41')).toBeTruthy();
    expect(screen.getByText('View')).toBeTruthy();
    expect(screen.queryByLabelText('Search')).toBeNull();
    expect(
      screen.getByText("Shared recordings play from the server. They aren't copied to this phone."),
    ).toBeTruthy();
    expect(screen.queryByText('Mine')).toBeNull();

    await fireEvent.press(screen.getByTestId('shared-row-shared-1'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/shared-recording/[id]',
      params: {
        id: 'shared-1',
        title: 'Voice note.m4a',
        ownerName: 'Mia Chen',
        recordedLabel: '2 Dec 2026, 09:05',
        lengthLabel: '3:41',
      },
    });
  });

  it('shows the Link pill for a link-access row', async () => {
    const api = createFakeRecordingsApi();
    const page = await api.listShared();
    api.listShared = async () => ({
      ...page,
      rows: [{ ...page.rows[0], access: 'link' as const }],
    });
    await renderWith(api);

    await fireEvent.press(await screen.findByText(/^Shared \d/));
    expect(await screen.findByText('Link')).toBeTruthy();
    expect(screen.queryByText('View')).toBeNull();
  });

  it('keeps the list when offline and re-checks the session when refused', async () => {
    const offline = createFakeRecordingsApi();
    offline.listShared = async () => {
      throw new ApiFailure('offline');
    };
    await renderWith(offline);
    await screen.findByText('Mine');
    expect(screen.queryByText(/^Shared/)).toBeNull();

    const refused = createFakeRecordingsApi();
    refused.listShared = async () => {
      throw new ApiFailure('unauthorized', 401);
    };
    const me = jest.spyOn(refused, 'me');
    await renderWith(refused);
    await waitFor(() => expect(me).toHaveBeenCalled());
  });

  it('keeps the chip and its count when a later refresh fails offline', async () => {
    const api = createFakeRecordingsApi();
    const good = api.listShared;
    const { refocus } = await renderWith(api);
    expect(await screen.findByText(/^Shared 1/)).toBeTruthy();

    const failing = jest.fn(async () => {
      throw new ApiFailure('offline');
    });
    api.listShared = failing;
    await refocus();
    await waitFor(() => expect(failing).toHaveBeenCalled());
    await failing.mock.results[0].value.catch(() => undefined);

    expect(screen.getByText(/^Shared 1/)).toBeTruthy();
    api.listShared = good;
  });

  it('closes an open search when Shared is selected', async () => {
    await renderWith(createFakeRecordingsApi());
    await fireEvent.press(await screen.findByTestId('search-open'));
    expect(screen.getByTestId('search-input')).toBeTruthy();

    await fireEvent.press(await screen.findByText(/^Shared 1/));
    expect(screen.queryByTestId('search-input')).toBeNull();
  });
});

describe('lock screen tag', () => {
  it('RecordingsScreen_LockScreenRow_ShowsTag', async () => {
    const repo = createFakeRecordingsRepo();
    await repo.add({ ...base, externalId: 'l', startedFrom: 'lockScreen' });
    await renderHome(repo);

    expect(await screen.findByText('Lock screen')).toBeOnTheScreen();
  });

  it('RecordingsScreen_AppRow_ShowsNoTag', async () => {
    const repo = createFakeRecordingsRepo();
    await repo.add({ ...base, externalId: 'a' });
    await renderHome(repo);

    await screen.findByTestId('recording-row-rec-1');
    expect(screen.queryByText('Lock screen')).toBeNull();
  });
});

describe('RecordingsScreen', () => {
  beforeEach(() => mockPush.mockClear());

  it('RecordingsScreen: a row opens the recording with its preview', async () => {
    const repo = createFakeRecordingsRepo();
    const { recording } = await repo.add({ ...base, externalId: 'a', title: 'Design review' });
    await repo.update(recording.id, { stage: 'transcribing', progress: 0.63 });
    await renderHome(repo);

    await fireEvent.press(await screen.findByTestId(`recording-row-${recording.id}`));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/recording/[id]',
      params: {
        id: recording.id,
        title: 'Design review',
        when: '07:15',
        duration: '18:04',
        sourceKind: 'plaud',
        sourceName: 'Recorder',
        stage: 'transcribing',
        progress: '0.63',
      },
    });
  });

  it('RecordingsScreen: rows are 58 high', async () => {
    const repo = createFakeRecordingsRepo();
    const { recording } = await repo.add({ ...base, externalId: 'a', title: 'Design review' });
    await renderHome(repo);

    expect(await screen.findByTestId(`recording-row-${recording.id}`)).toHaveStyle({
      minHeight: 58,
    });
  });

  it('RecordingsScreen: the record button plays the medium haptic', async () => {
    await renderHome(createFakeRecordingsRepo());
    await act(async () => undefined);
    jest.mocked(Haptics.impactAsync).mockClear();

    await fireEvent.press(screen.getByLabelText('Record'));

    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Medium);
    expect(mockPush).toHaveBeenCalledWith('/record');
  });
});
