import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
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
  setupSummary,
  summaryGolden,
} from '../../test-support/recordingPage';
import { withSessionAuth } from '../../testing/withSessionAuth';
import { RecordingScreen } from './RecordingScreen';

// The frame: title, meta, tabs, rename, delete, copy and share, and the first frame of the page.
const mockBack = jest.fn();
const mockShow = jest.fn();
let mockParams: Record<string, string> = { id: 'rec-1' };
// The nav bar's stand-in draws what the screen's Stack.Screen options set: the title and the headerRight.
jest.mock('expo-router', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    useRouter: () => ({ back: mockBack }),
    useLocalSearchParams: () => mockParams,
    useIsFocused: () => true,
    Stack: {
      Screen: ({ options }: { options: { title?: string; headerRight?: () => unknown } }) => (
        <>
          <Text testID="nav-title">{options.title}</Text>
          {options.headerRight?.()}
        </>
      ),
    },
  };
});
jest.mock('../../theme/Toast', () => ({
  ...jest.requireActual('../../theme/Toast'),
  useToast: () => ({ show: mockShow }),
}));

const preview = {
  id: 'rec-1',
  title: 'Design review: onboarding',
  when: 'Today 10:02',
  duration: '42:18',
  sourceKind: 'mic',
  sourceName: 'Phone mic',
  stage: 'uploaded',
};

describe('recording', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockParams = { id: 'rec-1' };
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

  it('RecordingScreen: title and more button are in the nav bar', async () => {
    await setup();
    expect(screen.getByTestId('nav-title')).toHaveTextContent(base.title);
    expect(screen.getByRole('button', { name: 'More' })).toBeOnTheScreen();
  });

  it('RecordingScreen: meta line ends in the state pill', async () => {
    await setup();
    const meta = screen.getByTestId('recording-meta');
    const last = meta.children[meta.children.length - 1];
    if (typeof last === 'string' || last === undefined)
      throw new Error('the meta line ends in text');
    expect(within(last).getByTestId(/^state-pill-/)).toBeOnTheScreen();
    expect(screen.getByText('Recorder')).toBeOnTheScreen();
  });

  it('RecordingScreen: first frame shows the preview title and placeholders before the recording loads', async () => {
    mockParams = { ...preview };
    const repo: RecordingsRepo = createFakeRecordingsRepo();
    jest.spyOn(repo, 'get').mockReturnValue(new Promise(() => undefined));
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
    expect(screen.getByTestId('nav-title')).toHaveTextContent('Design review: onboarding');
    expect(screen.getByText('Phone mic')).toBeOnTheScreen();
    expect(screen.getByText('Today 10:02')).toBeOnTheScreen();
    expect(screen.getByText('42:18')).toBeOnTheScreen();
    expect(screen.getByTestId('state-pill-uploaded')).toBeOnTheScreen();
    expect(screen.getByTestId('transcript-placeholders')).toBeOnTheScreen();
    expect(screen.queryByText('This recording is not on the phone.')).toBeNull();
  });

  it('RecordingScreen: a deep link without a preview still opens the page', async () => {
    mockParams = { id: 'rec-1' };
    await setup();
    expect(screen.queryByTestId('transcript-placeholders')).toBeNull();
    expect(screen.getByText('Hello there')).toBeOnTheScreen();
  });

  it('RecordingScreen: the player is docked below the transcript', async () => {
    await setup();
    const order = screen.container.queryAll(() => true);
    const line = order.indexOf(screen.getByText('Hello there'));
    const player = order.indexOf(screen.getByTestId('recording-player'));
    expect(line).toBeGreaterThan(-1);
    expect(player).toBeGreaterThan(line);
    expect(screen.getByTestId('recording-dock')).toBeOnTheScreen();
  });

  it('RecordingScreen: Copy summary shows a toast', async () => {
    await setupSummary(summaryGolden('summary-card-ready'));
    await screen.findByText('Meeting · detected');
    await openMenu('Copy summary');
    await waitFor(() => expect(mockShow).toHaveBeenCalledWith('Summary copied'));
  });

  it('RecordingScreen: the meta line text is capped at 1.2x font scale, the lock-screen tag included', async () => {
    await setup({ startedFrom: 'lockScreen' });
    const meta = screen.getByTestId('recording-meta');
    for (const text of ['Recorder', 'Lock screen', '1:00']) {
      expect(within(meta).getByText(text).props.maxFontSizeMultiplier).toBe(1.2);
    }
  });

  it('RecordingScreen: the loading frame shows placeholders even without a preview', async () => {
    mockParams = { id: 'rec-1' };
    const repo: RecordingsRepo = createFakeRecordingsRepo();
    jest.spyOn(repo, 'get').mockReturnValue(new Promise(() => undefined));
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
    expect(screen.getByTestId('transcript-placeholders')).toBeOnTheScreen();
  });

  it('RecordingScreen: the loading frame has a disabled More button in the nav bar', async () => {
    mockParams = { ...preview };
    const repo: RecordingsRepo = createFakeRecordingsRepo();
    jest.spyOn(repo, 'get').mockReturnValue(new Promise(() => undefined));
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
    expect(screen.getByRole('button', { name: 'More' })).toBeDisabled();
    expect(screen.getByText('Transcript')).toBeOnTheScreen();
  });
});
