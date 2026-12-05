import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, Share } from 'react-native';
import { useAudioPlayer } from 'expo-audio';
import { createFakePipeline } from '../../core/pipeline/fakePipeline';
import { createFakeRecordingsRepo } from '../../core/recordings/fakeRecordingsRepo';
import type { NewRecording, RecordingsRepo } from '../../core/recordings/RecordingsRepo';
import { ServicesProvider } from '../../services/ServicesProvider';
import { RecordingScreen } from './RecordingScreen';

const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack }),
  useLocalSearchParams: () => ({ id: 'rec-1' }),
}));

const base: NewRecording = {
  sourceKind: 'plaud',
  sourceName: 'Plaud',
  externalId: 'x',
  title: 'Plaud · 5 Dec 07:15',
  recordedAt: '2026-12-05T07:15:00+07:00',
  durationMs: 60_000,
  audioUri: 'file:///a.m4a',
  mimeType: 'audio/mp4',
};

async function setup(over: Partial<NewRecording> = {}) {
  const repo: RecordingsRepo = createFakeRecordingsRepo();
  const pipeline = createFakePipeline();
  await repo.add({ ...base, ...over });
  await repo.appendSegments('rec-1', [
    { startMs: 0, endMs: 4000, text: 'Hello there' },
    { startMs: 4000, endMs: 9000, text: 'Second line' },
  ]);
  await render(
    <ServicesProvider overrides={{ repo, pipeline }}>
      <RecordingScreen />
    </ServicesProvider>,
  );
  await screen.findByText('Hello there');
  return { repo, pipeline };
}

async function openMenu(item: string) {
  fireEvent.press(screen.getByLabelText('More'));
  fireEvent.press(await screen.findByText(item));
}

describe('recording', () => {
  beforeEach(() => jest.clearAllMocks());

  it('recording: tap segment seeks', async () => {
    await setup();
    fireEvent.press(screen.getByTestId('segment-1'));
    expect(jest.mocked(useAudioPlayer).mock.results[0]?.value.seekTo).toHaveBeenCalledWith(4);
  });

  it('recording: rename updates title', async () => {
    const { repo } = await setup();
    await openMenu('Rename');
    fireEvent.changeText(await screen.findByTestId('rename-input'), '  Standup  ');
    await screen.findByDisplayValue('  Standup  ');
    fireEvent.press(screen.getByText('Save'));
    expect(await screen.findByText('Standup')).toBeOnTheScreen();
    expect((await repo.get('rec-1'))?.title).toBe('Standup');
  });

  it('recording: share sends transcript text', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await setup();
    await openMenu('Share transcript');
    expect(share).toHaveBeenCalledWith({
      message: 'Plaud · 5 Dec 07:15\n\nHello there\nSecond line',
    });
  });

  it('recording: transcribe again requeues', async () => {
    const { repo, pipeline } = await setup();
    await repo.update('rec-1', { stage: 'uploaded' });
    await openMenu('Transcribe again');
    await waitFor(() => expect(pipeline.kicks).toBe(1));
    expect((await repo.get('rec-1'))?.stage).toBe('queued');
    expect(await repo.segments('rec-1')).toEqual([]);
  });

  it('recording: delete asks then hides', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { repo } = await setup();
    await openMenu('Delete');
    expect(alert).toHaveBeenCalledTimes(1);
    expect((await repo.get('rec-1'))?.deletedAt).toBeUndefined();

    const buttons = alert.mock.calls[0]?.[2];
    buttons?.find((b) => b.text === 'Delete')?.onPress?.();

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect((await repo.get('rec-1'))?.deletedAt).toBeDefined();
    expect(await repo.list()).toEqual([]);
  });

  it('recording: retry failed upload requeues', async () => {
    const { repo, pipeline } = await setup();
    await repo.update('rec-1', {
      stage: 'failed',
      error: { stage: 'upload', message: 'HTTP 500' },
    });
    fireEvent.press(await screen.findByText('Retry'));
    await waitFor(() => expect(pipeline.kicks).toBe(1));
    const row = await repo.get('rec-1');
    expect(row?.stage).toBe('transcribed');
    expect(row?.error).toBeUndefined();
  });

  it("recording: audio gone says it's on the server", async () => {
    await setup({ audioUri: null });
    expect(screen.getByText('Audio is on your server')).toBeOnTheScreen();
    expect(screen.queryByTestId('recording-player')).toBeNull();
  });
});
