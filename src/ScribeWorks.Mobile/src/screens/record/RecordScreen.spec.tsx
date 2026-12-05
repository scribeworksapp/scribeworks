import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import {
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
  useAudioRecorder,
} from 'expo-audio';
import { Linking } from 'react-native';
import { createFakePipeline } from '../../core/pipeline/fakePipeline';
import { createFakeRecordingsRepo } from '../../core/recordings/fakeRecordingsRepo';
import { ServicesProvider } from '../../services/ServicesProvider';
import { RecordScreen } from './RecordScreen';

const mockBack = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ back: mockBack }) }));

const denied = { status: 'denied', granted: false, canAskAgain: false, expires: 'never' };

function fakeRecorder(over: Record<string, unknown> = {}) {
  return {
    isRecording: false,
    uri: 'file:///cache/Recording.m4a',
    prepareToRecordAsync: jest.fn(async () => undefined),
    record: jest.fn(),
    pause: jest.fn(),
    stop: jest.fn(async () => undefined),
    getStatus: jest.fn(() => ({ isRecording: true, durationMillis: 5000, metering: -30 })),
    ...over,
  };
}

async function setup(recorder = fakeRecorder(), now?: () => number) {
  jest.mocked(useAudioRecorder).mockReturnValue(recorder as never);
  const repo = createFakeRecordingsRepo();
  const pipeline = createFakePipeline();
  await render(
    <ServicesProvider overrides={{ repo, pipeline }}>
      <RecordScreen now={now} />
    </ServicesProvider>,
  );
  return { repo, pipeline, recorder };
}

describe('record', () => {
  beforeEach(() => mockBack.mockClear());

  // Device bug: after the tap the screen read READY 00:00, and later RECORDING with a clock that never moved. The
  // status waited for the recorder to finish starting, and the clock read the polled recorder state (stubbed here at
  // 0 ms, as it was on the device), so neither followed the tap.
  it('reads RECORDING on the tap, before the recorder has finished starting', async () => {
    let finishPrepare: () => void = () => undefined;
    const recorder = fakeRecorder({
      prepareToRecordAsync: jest.fn(
        () => new Promise<undefined>((r) => (finishPrepare = () => r(undefined))),
      ),
    });
    await setup(recorder);

    await fireEvent.press(screen.getByLabelText('Record'));

    expect(screen.getByText('RECORDING')).toBeOnTheScreen();
    expect(screen.queryByText('READY')).toBeNull();
    finishPrepare();
  });

  it('goes back to READY when the recorder fails to start', async () => {
    await setup(
      fakeRecorder({
        prepareToRecordAsync: jest.fn(async () => {
          throw new Error('mic busy');
        }),
      }),
    );
    await fireEvent.press(screen.getByLabelText('Record'));
    expect(await screen.findByText(/mic busy/)).toBeOnTheScreen();
    expect(screen.getByText('READY')).toBeOnTheScreen();
  });

  it('the clock ticks from our own timer, not the recorder state', async () => {
    jest.useFakeTimers();
    try {
      let t = 1_000_000;
      await setup(fakeRecorder(), () => t);
      await fireEvent.press(screen.getByLabelText('Record'));
      expect(screen.getByText('00:00')).toBeOnTheScreen();

      t += 3000;
      await act(async () => {
        jest.advanceTimersByTime(250);
      });
      expect(screen.getByText('00:03')).toBeOnTheScreen();

      t += 62_000;
      await act(async () => {
        jest.advanceTimersByTime(250);
      });
      expect(screen.getByText('01:05')).toBeOnTheScreen();
    } finally {
      jest.useRealTimers();
    }
  });

  it('pause freezes the clock and resume carries on', async () => {
    jest.useFakeTimers();
    try {
      let t = 0;
      const { recorder } = await setup(fakeRecorder(), () => t);
      await fireEvent.press(screen.getByLabelText('Record'));
      t += 5000;
      await act(async () => {
        jest.advanceTimersByTime(250);
      });
      await fireEvent.press(screen.getByLabelText('Pause'));
      expect(recorder.pause).toHaveBeenCalled();
      expect(screen.getByText('PAUSED')).toBeOnTheScreen();
      t += 20_000;
      await act(async () => {
        jest.advanceTimersByTime(1000);
      });
      expect(screen.getByText('00:05')).toBeOnTheScreen();

      await fireEvent.press(screen.getByLabelText('Resume'));
      expect(screen.getByText('RECORDING')).toBeOnTheScreen();
      t += 2000;
      await act(async () => {
        jest.advanceTimersByTime(250);
      });
      expect(screen.getByText('00:07')).toBeOnTheScreen();
    } finally {
      jest.useRealTimers();
    }
  });

  it('shows Pause, Stop and Title while recording, and no Discard', async () => {
    await setup();
    await fireEvent.press(screen.getByLabelText('Record'));
    expect(screen.getByLabelText('Pause')).toBeOnTheScreen();
    expect(screen.getByLabelText('Stop')).toBeOnTheScreen();
    expect(screen.getByLabelText('Title')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Discard')).toBeNull();
  });

  it('a typed title names the recording', async () => {
    const { repo } = await setup();
    await fireEvent.press(screen.getByLabelText('Record'));
    await fireEvent.press(screen.getByLabelText('Title'));
    await fireEvent.changeText(screen.getByLabelText('Recording title'), '  Standup  ');
    await fireEvent.press(screen.getByLabelText('Stop'));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect((await repo.list())[0].title).toBe('Standup');
  });

  it('stop adds a queued mic recording with default title', async () => {
    const { repo, pipeline, recorder } = await setup();

    await fireEvent.press(screen.getByLabelText('Record'));
    await screen.findByText('RECORDING');
    expect(recorder.record).toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText('Stop'));

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    const rows = await repo.list();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      sourceKind: 'mic',
      sourceName: 'Phone mic',
      stage: 'queued',
      durationMs: 5000,
    });
    expect(rows[0].title).toMatch(/^Phone mic · \d{1,2} [A-Z][a-z]{2} \d{2}:\d{2}$/);
    expect(pipeline.kicks).toBe(1);
  });

  it('permission denied explains', async () => {
    jest.mocked(getRecordingPermissionsAsync).mockResolvedValueOnce(denied as never);
    jest.mocked(requestRecordingPermissionsAsync).mockResolvedValueOnce(denied as never);
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    const { recorder } = await setup();

    await fireEvent.press(screen.getByLabelText('Record'));

    expect(await screen.findByTestId('record-permission-denied')).toBeOnTheScreen();
    expect(screen.getByText(/needs the microphone/)).toBeOnTheScreen();
    expect(recorder.record).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Open settings'));
    expect(openSettings).toHaveBeenCalled();
    openSettings.mockRestore();
  });

  it('start failure shows error', async () => {
    await setup(
      fakeRecorder({
        prepareToRecordAsync: jest.fn(async () => {
          throw new Error('mic busy');
        }),
      }),
    );

    await fireEvent.press(screen.getByLabelText('Record'));

    expect(await screen.findByText(/Recording could not start. mic busy/)).toBeOnTheScreen();
    expect(screen.queryByText('RECORDING')).toBeNull();
  });
});
