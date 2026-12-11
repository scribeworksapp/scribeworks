import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, Share } from 'react-native';
import { createFakePipeline } from '../../core/pipeline/fakePipeline';
import { createFakeRecordingsRepo } from '../../core/recordings/fakeRecordingsRepo';
import type { RecordingsRepo } from '../../core/recordings/RecordingsRepo';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { ServicesProvider } from '../../services/ServicesProvider';
import {
  openMenu,
  recordingBase as base,
  setupRecording as setup,
} from '../../test-support/recordingPage';
import { withSessionAuth } from '../../testing/withSessionAuth';
import { RecordingScreen } from './RecordingScreen';

// The frame: title, meta, tabs, rename, delete, copy and share, and the first frame of the page.
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack }),
  useLocalSearchParams: () => ({ id: 'rec-1' }),
  useIsFocused: () => true,
}));

describe('recording', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('RecordingScreen_LockScreenRecording_ShowsTagInDetails', async () => {
    await setup({ startedFrom: 'lockScreen' });
    expect(screen.getByText('Lock screen')).toBeOnTheScreen();
  });

  it('RecordingScreen_AppRecording_ShowsNoTag', async () => {
    await setup();
    expect(screen.queryByText('Lock screen')).toBeNull();
  });

  it('recording: rename updates title', async () => {
    const { repo } = await setup();
    await openMenu('Rename');
    await fireEvent.changeText(await screen.findByTestId('rename-input'), '  Standup  ');
    await screen.findByDisplayValue('  Standup  ');
    await fireEvent.press(screen.getByText('Save'));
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
      message: 'Recorder · 5 Dec 07:15\n\nHello there\nSecond line',
    });
  });

  it('recording: delete asks then hides', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { repo } = await setup();
    await openMenu('Delete recording');
    expect(alert).toHaveBeenCalledTimes(1);
    expect((await repo.get('rec-1'))?.deletedAt).toBeUndefined();

    const buttons = alert.mock.calls[0]?.[2];
    buttons?.find((b) => b.text === 'Delete')?.onPress?.();

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect((await repo.get('rec-1'))?.deletedAt).toBeDefined();
    expect(await repo.list()).toEqual([]);
  });

  it('recording: delete clears the saved speaker windows', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { speakerWindows } = await setup();
    expect(await speakerWindows.load('rec-1')).toHaveLength(1);
    await openMenu('Delete recording');

    alert.mock.calls[0]?.[2]?.find((b) => b.text === 'Delete')?.onPress?.();

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(await speakerWindows.load('rec-1')).toEqual([]);
  });

  it('recording: a failed delete shows the error and keeps the recording', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { repo } = await setup();
    jest.spyOn(repo, 'softDelete').mockRejectedValue(new Error('disk full'));
    mockBack.mockClear();
    await openMenu('Delete recording');
    const buttons = alert.mock.calls[0]?.[2];
    buttons?.find((b) => b.text === 'Delete')?.onPress?.();
    expect(await screen.findByTestId('delete-error')).toHaveTextContent(/disk full/);
    expect(mockBack).not.toHaveBeenCalled();
    expect((await repo.get('rec-1'))?.deletedAt).toBeUndefined();
  });

  it('recording: the tabs are a segmented control with the chosen one selected', async () => {
    await setup();
    const tabs = screen.getByTestId('recording-tabs');
    expect(tabs).toBeOnTheScreen();
    const summaryTab = screen.getByRole('tab', { name: 'Summary' });
    const transcriptTab = screen.getByRole('tab', { name: 'Transcript' });
    expect(transcriptTab.props.accessibilityState.selected).toBe(true);
    expect(summaryTab.props.accessibilityState.selected).toBe(false);
    await fireEvent.press(summaryTab);
    expect(screen.getByRole('tab', { name: 'Summary' }).props.accessibilityState.selected).toBe(
      true,
    );
    expect(screen.getByRole('tab', { name: 'Transcript' }).props.accessibilityState.selected).toBe(
      false,
    );
  });

  it('recording: an existing row never shows the not-found text while it loads', async () => {
    const repo: RecordingsRepo = createFakeRecordingsRepo();
    await repo.add({ ...base });
    await render(
      <ServicesProvider
        overrides={withSessionAuth(createFakeSessionStore(), {
          repo,
          pipeline: createFakePipeline(),
        })}
      >
        <RecordingScreen />
      </ServicesProvider>,
    );
    expect(screen.queryByText('This recording is not on the phone.')).toBeNull();
    await screen.findByText(base.title);
    expect(screen.queryByText('This recording is not on the phone.')).toBeNull();
  });

  it('recording: a row that is not there says so once the lookup returns', async () => {
    const repo: RecordingsRepo = createFakeRecordingsRepo();
    await render(
      <ServicesProvider
        overrides={withSessionAuth(createFakeSessionStore(), {
          repo,
          pipeline: createFakePipeline(),
        })}
      >
        <RecordingScreen />
      </ServicesProvider>,
    );
    expect(await screen.findByText('This recording is not on the phone.')).toBeOnTheScreen();
  });
});
