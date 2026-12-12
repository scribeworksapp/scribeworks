import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { fixedNow, openMenu, setupRecording as setup } from '../../test-support/recordingPage';
import type { RecordingDetailsSheetProps } from './RecordingDetailsSheet';
import { whenLabel } from './segmentLogic';

// The menu and what each row does, including Send to webhooks.
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn() }),
  useLocalSearchParams: () => ({ id: 'rec-1' }),
  useIsFocused: () => true,
  Stack: jest.requireActual('../../test-support/expoRouterStack').Stack,
}));

let mockDetailsProps: RecordingDetailsSheetProps | null = null;
jest.mock('./RecordingDetailsSheet', () => ({
  RecordingDetailsSheet: (props: RecordingDetailsSheetProps) => {
    mockDetailsProps = props;
    const { Pressable: Press, View: Box } = jest.requireActual('react-native');
    return (
      <Box testID="recording-details">
        <Press accessibilityLabel="Close details" onPress={props.onClose} />
      </Box>
    );
  },
}));

describe('recording', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDetailsProps = null;
  });

  it('recording: the menu shows Send to webhooks, on by default', async () => {
    await setup();
    await fireEvent.press(screen.getByLabelText('More'));
    const row = await screen.findByLabelText('Send to webhooks');
    expect(row.props.accessibilityState.checked).toBe(true);
    expect(screen.getByText("Your webhooks and the server's get this recording")).toBeOnTheScreen();
  });

  it('recording: turning it off before upload stores it and calls no API', async () => {
    const { repo, webhooks } = await setup();
    await fireEvent.press(screen.getByLabelText('More'));
    await fireEvent.press(await screen.findByLabelText('Send to webhooks'));
    await waitFor(async () => expect((await repo.get('rec-1'))?.sendToWebhooks).toBe(false));
    expect(webhooks.sent).toEqual([]);
    expect(
      await screen.findByText(/Off: nothing about this recording goes to your 0 webhooks/),
    ).toBeOnTheScreen();
  });

  it('recording: turning it off after upload tells the server, then stores it', async () => {
    const { repo, webhooks } = await setup();
    await repo.update('rec-1', { serverId: 'srv-1' });
    webhooks.summaryValue = { ...webhooks.summaryValue, mineOn: 2, serverCount: 1 };
    await fireEvent.press(screen.getByLabelText('More'));
    await fireEvent.press(await screen.findByLabelText('Send to webhooks'));
    await waitFor(async () => expect((await repo.get('rec-1'))?.sendToWebhooks).toBe(false));
    expect(webhooks.sent).toEqual([{ serverId: 'srv-1', send: false }]);
    expect(
      await screen.findByText(
        'Off: nothing about this recording goes to your 2 webhooks or the 1 server webhook',
      ),
    ).toBeOnTheScreen();
  });

  it('recording: a failed change puts the switch back and says why', async () => {
    const { repo, webhooks } = await setup();
    await repo.update('rec-1', { serverId: 'srv-1' });
    await fireEvent.press(screen.getByLabelText('More'));
    const row = await screen.findByLabelText('Send to webhooks');
    webhooks.failWith = new Error('offline');
    await fireEvent.press(row);
    expect(
      await screen.findByText("Couldn't reach the server. Try again when you're online."),
    ).toBeOnTheScreen();
    expect((await repo.get('rec-1'))?.sendToWebhooks).toBe(true);
    expect(screen.getByLabelText('Send to webhooks').props.accessibilityState.checked).toBe(true);
  });

  it('recording: a failed local save says so, not that the server is unreachable', async () => {
    const { repo } = await setup();
    await fireEvent.press(screen.getByLabelText('More'));
    const row = await screen.findByLabelText('Send to webhooks');
    jest.spyOn(repo, 'update').mockRejectedValue(new Error('disk full'));
    await fireEvent.press(row);
    expect(
      await screen.findByText("Couldn't save the change on this phone. Try again."),
    ).toBeOnTheScreen();
    expect(screen.queryByText(/Couldn't reach the server/)).toBeNull();
  });

  it('recording: a second change while one is in flight is ignored', async () => {
    const { repo, webhooks } = await setup();
    await repo.update('rec-1', { serverId: 'srv-1' });
    await fireEvent.press(screen.getByLabelText('More'));
    const row = await screen.findByLabelText('Send to webhooks');
    let release: () => void = () => undefined;
    const calls: boolean[] = [];
    webhooks.setSendToWebhooks = (_id, send) => {
      calls.push(send);
      return new Promise<void>((resolve) => (release = resolve));
    };
    await fireEvent.press(row);
    await fireEvent.press(row);
    expect(calls).toEqual([false]);
    release();
    await waitFor(async () => expect((await repo.get('rec-1'))?.sendToWebhooks).toBe(false));
  });

  it('recording: the webhooks error is a toast that goes away, not a line in the menu', async () => {
    const { repo, webhooks } = await setup();
    await repo.update('rec-1', { serverId: 'srv-1' });
    await fireEvent.press(screen.getByLabelText('More'));
    webhooks.failWith = new Error('offline');
    await fireEvent.press(await screen.findByLabelText('Send to webhooks'));
    await screen.findByText("Couldn't reach the server. Try again when you're online.");
    await fireEvent.press(screen.getByLabelText('More'));
    await fireEvent.press(screen.getByLabelText('More'));
    await screen.findByLabelText('Send to webhooks');
    // The toast shows for 2.5 s and the reopened menu draws no error line of its own.
    await waitFor(() => expect(screen.queryByText(/Couldn't reach the server/)).toBeNull(), {
      timeout: 4000,
    });
  });

  it('recording: Transcribe again in the menu opens its sheet and queues nothing', async () => {
    const { repo, pipeline } = await setup();
    await repo.update('rec-1', { stage: 'uploaded' });
    await openMenu('Transcribe again');
    await screen.findByText(/Which languages\?/);
    expect(pipeline.kicks).toBe(0);
    expect((await repo.get('rec-1'))?.stage).toBe('uploaded');
    expect((await repo.segments('rec-1')).length).toBe(2);
  });

  it('Details_ShouldOpenTheSheetWithTranscribedLabels', async () => {
    const { repo } = await setup();
    const uploadedAt = '2026-12-05T10:02:00+07:00';
    await repo.update('rec-1', {
      engine: 'sherpa-onnx:whisper-small',
      serverId: 'srv-1',
      uploadedAt,
    });
    await openMenu('Details');

    await waitFor(() => expect(mockDetailsProps).not.toBeNull());
    expect(mockDetailsProps?.serverId).toBe('srv-1');
    expect(mockDetailsProps?.transcribed).toEqual({
      deviceLabel: 'This phone',
      modelLabel: 'Whisper small',
      whenLabel: whenLabel(uploadedAt, fixedNow),
    });
    expect(screen.getByTestId('recording-details')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Close details'));
    expect(screen.queryByTestId('recording-details')).not.toBeOnTheScreen();
  });

  it('Details_WhenNotUploaded_ShouldPassNoServerId', async () => {
    await setup();
    await openMenu('Details');

    await waitFor(() => expect(mockDetailsProps).not.toBeNull());
    expect(mockDetailsProps?.serverId).toBeUndefined();
  });
});
