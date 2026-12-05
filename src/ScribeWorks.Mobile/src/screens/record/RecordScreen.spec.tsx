import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import {
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
  useAudioRecorder,
} from 'expo-audio';
import { Alert, Linking } from 'react-native';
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
    stop: jest.fn(async () => undefined),
    getStatus: jest.fn(() => ({ isRecording: true, durationMillis: 5000, metering: -30 })),
    ...over,
  };
}

async function setup(recorder = fakeRecorder()) {
  jest.mocked(useAudioRecorder).mockReturnValue(recorder as never);
  const repo = createFakeRecordingsRepo();
  const pipeline = createFakePipeline();
  await render(
    <ServicesProvider overrides={{ repo, pipeline }}>
      <RecordScreen />
    </ServicesProvider>,
  );
  return { repo, pipeline, recorder };
}

describe('record', () => {
  beforeEach(() => mockBack.mockClear());

  it('stop adds a queued mic recording with default title', async () => {
    const { repo, pipeline, recorder } = await setup();

    await fireEvent.press(screen.getByLabelText('Record'));
    await screen.findByText('● RECORDING');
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

  it('discard asks first', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { repo, recorder } = await setup();
    await fireEvent.press(screen.getByLabelText('Record'));
    await screen.findByText('● RECORDING');

    await fireEvent.press(screen.getByLabelText('Discard'));

    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls[0][0]).toBe('Discard this recording?');
    expect(recorder.stop).not.toHaveBeenCalled();
    expect(mockBack).not.toHaveBeenCalled();

    const buttons = alert.mock.calls[0][2] ?? [];
    buttons.find((b) => b.style === 'destructive')?.onPress?.();
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(recorder.stop).toHaveBeenCalled();
    expect(await repo.list()).toEqual([]);
    alert.mockRestore();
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
    expect(screen.queryByText('● RECORDING')).toBeNull();
  });
});
