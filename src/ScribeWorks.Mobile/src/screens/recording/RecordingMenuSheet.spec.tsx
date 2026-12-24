import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Share, StyleSheet } from 'react-native';
import { createFakePipeline } from '../../core/pipeline/fakePipeline';
import { createFakeRecordingsRepo } from '../../core/recordings/fakeRecordingsRepo';
import type { NewRecording } from '../../core/recordings/RecordingsRepo';
import { createFakeSpeakersApi } from '../../core/speakers/fakeSpeakersApi';
import type { SummaryCard } from '../../core/summary/types';
import { createFakeRecordingsApi } from '../../core/upload/fakeUpload';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../theme/Toast';
import { lightColors } from '../../theme';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { withSessionAuth } from '../../testing/withSessionAuth';
import { RecordingMenuSheet, type RecordingMenuSheetProps } from './RecordingMenuSheet';
import { RecordingScreen } from './RecordingScreen';

jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn() }),
  useLocalSearchParams: () => ({ id: 'rec-1' }),
  useIsFocused: () => true,
  Stack: jest.requireActual('../../test-support/expoRouterStack').Stack,
}));

const golden = (name: string): SummaryCard =>
  JSON.parse(
    readFileSync(join(__dirname, '../../../../contracts/summaries', `${name}.json`), 'utf8'),
  ) as SummaryCard;

// The sheet's own components use the toast, so every render wraps in its provider.
const mount = (ui: React.ReactElement) => render(<ToastProvider>{ui}</ToastProvider>);

const noop = () => undefined;
const saved = async () => undefined;
const props = (over: Partial<RecordingMenuSheetProps> = {}): RecordingMenuSheetProps => ({
  open: true,
  onClose: noop,
  hasSummary: true,
  hasTranscript: true,
  canTranscribeAgain: true,
  sendToWebhooks: true,
  webhookSummary: null,
  webhookError: null,
  onCopySummary: noop,
  onShareSummary: noop,
  onShareTranscript: noop,
  onRename: noop,
  onTranscribeAgain: noop,
  onDetails: noop,
  onSendToWebhooksChange: saved,
  onDelete: noop,
  ...over,
});

describe('RecordingMenuSheet', () => {
  it('sheet: shows every row, the sub-lines and the footer', async () => {
    await mount(<RecordingMenuSheet {...props()} />);
    for (const text of [
      'Copy summary',
      'Share summary',
      'As text, to any app',
      'Share transcript',
      'Rename',
      'Transcribe again',
      'The summary is made again afterwards',
      'Send to webhooks',
      'Delete recording',
      'To edit the summary or change its template, open the recording on the web.',
    ]) {
      expect(screen.getByText(text)).toBeOnTheScreen();
    }
  });

  it('sheet: leaves out the rows that do not apply', async () => {
    await mount(
      <RecordingMenuSheet
        {...props({ hasSummary: false, hasTranscript: false, canTranscribeAgain: false })}
      />,
    );
    expect(screen.queryByText('Copy summary')).toBeNull();
    expect(screen.queryByText('Share summary')).toBeNull();
    expect(screen.queryByText('Share transcript')).toBeNull();
    expect(screen.queryByText('Transcribe again')).toBeNull();
    expect(screen.queryByText(/open the recording on the web/)).toBeNull();
    expect(screen.getByText('Rename')).toBeOnTheScreen();
    expect(screen.getByText('Send to webhooks')).toBeOnTheScreen();
    expect(screen.getByText('Delete recording')).toBeOnTheScreen();
  });

  it('Details_ShouldCallOnDetails', async () => {
    const calls: string[] = [];
    await mount(
      <RecordingMenuSheet
        {...props({ onClose: () => calls.push('close'), onDetails: () => calls.push('details') })}
      />,
    );

    await fireEvent.press(screen.getByText('Details'));

    expect(calls).toContain('details');
  });

  it('sheet: each row calls its own handler', async () => {
    const calls: string[] = [];
    await mount(
      <RecordingMenuSheet
        {...props({
          onCopySummary: () => calls.push('copy'),
          onShareSummary: () => calls.push('shareSummary'),
          onShareTranscript: () => calls.push('shareTranscript'),
          onRename: () => calls.push('rename'),
          onTranscribeAgain: () => void calls.push('again'),
          onDelete: () => calls.push('delete'),
          onClose: () => calls.push('close'),
          onSendToWebhooksChange: async (send) => void calls.push(`webhooks:${send}`),
        })}
      />,
    );
    for (const text of [
      'Copy summary',
      'Share summary',
      'Share transcript',
      'Rename',
      'Transcribe again',
      'Delete recording',
    ]) {
      await fireEvent.press(screen.getByText(text));
    }
    await fireEvent.press(screen.getByLabelText('Send to webhooks'));
    // Each row closes the sheet first, then runs its action.
    expect(calls).toEqual([
      'close',
      'copy',
      'close',
      'shareSummary',
      'close',
      'shareTranscript',
      'close',
      'rename',
      'again',
      'close',
      'delete',
      'webhooks:false',
    ]);
  });

  it('sheet: a row closes the sheet, then runs its action', async () => {
    const calls: string[] = [];
    await mount(
      <RecordingMenuSheet
        {...props({ onClose: () => calls.push('close'), onDelete: () => calls.push('delete') })}
      />,
    );
    await fireEvent.press(screen.getByText('Delete recording'));
    expect(calls).toEqual(['close', 'delete']);
  });

  it('sheet: Transcribe again is busy until its call returns, and a second press is ignored', async () => {
    let release: () => void = () => undefined;
    const again = jest.fn(() => new Promise<void>((resolve) => (release = resolve)));
    await mount(<RecordingMenuSheet {...props({ onTranscribeAgain: again })} />);
    await fireEvent.press(screen.getByText('Transcribe again'));
    await fireEvent.press(screen.getByText('Transcribe again'));
    expect(again).toHaveBeenCalledTimes(1);
    release();
    await waitFor(() => expect(screen.getByLabelText('Transcribe again')).toBeEnabled());
    await fireEvent.press(screen.getByText('Transcribe again'));
    expect(again).toHaveBeenCalledTimes(2);
  });

  it('RecordingMenuSheet: every item is a sheet row and Delete is red', async () => {
    await mount(<RecordingMenuSheet {...props()} />);
    for (const name of [
      'Copy summary',
      'Share summary',
      'Share transcript',
      'Rename',
      'Transcribe again',
      'Details',
      'Delete recording',
    ]) {
      const row = screen.getByRole('button', { name });
      // A SheetRow is 48 dp high, 58 with a detail line.
      const height = StyleSheet.flatten(row.props.style).height;
      expect(height).toBe(row.props.accessibilityHint ? 58 : 48);
    }
    expect(screen.getByText('Delete recording')).toHaveStyle({ color: lightColors.danger });
    expect(screen.getByText('Rename')).toHaveStyle({ color: lightColors.ink });
  });

  it('RecordingMenuSheet: Send to webhooks rolls back when the save fails', async () => {
    const view = (error: string | null) => (
      <ToastProvider>
        <RecordingMenuSheet {...props({ webhookError: error })} />
      </ToastProvider>
    );
    const { rerender } = await render(view(null));
    await fireEvent.press(screen.getByLabelText('Send to webhooks'));
    expect(screen.getByLabelText('Send to webhooks').props.accessibilityState.checked).toBe(false);
    // The page keeps the stored value and reports the failure.
    await rerender(view("Couldn't reach the server. Try again when you're online."));
    expect(screen.getByLabelText('Send to webhooks').props.accessibilityState.checked).toBe(true);
    expect(
      await screen.findByText("Couldn't reach the server. Try again when you're online."),
    ).toBeOnTheScreen();
  });

  it('RecordingMenuSheet: a retry after a failed save keeps its flip while the error clears', async () => {
    const failed = "Couldn't reach the server. Try again when you're online.";
    const view = (error: string | null) => (
      <ToastProvider>
        <RecordingMenuSheet {...props({ webhookError: error })} />
      </ToastProvider>
    );
    const { rerender } = await render(view(null));
    await fireEvent.press(screen.getByLabelText('Send to webhooks'));
    await rerender(view(failed));
    expect(screen.getByLabelText('Send to webhooks').props.accessibilityState.checked).toBe(true);

    // The retry flips the switch, and the page clears the error before it saves again.
    await fireEvent.press(screen.getByLabelText('Send to webhooks'));
    await rerender(view(null));
    expect(screen.getByLabelText('Send to webhooks').props.accessibilityState.checked).toBe(false);

    // The same failure again still puts it back.
    await rerender(view(failed));
    expect(screen.getByLabelText('Send to webhooks').props.accessibilityState.checked).toBe(true);
  });

  it('sheet: every row has the label and its sub-line as the hint', async () => {
    await mount(<RecordingMenuSheet {...props()} />);
    expect(
      screen.getByRole('button', { name: 'Copy summary' }).props.accessibilityHint,
    ).toBeUndefined();
    expect(screen.getByRole('button', { name: 'Share summary' }).props.accessibilityHint).toBe(
      'As text, to any app',
    );
    expect(screen.getByRole('button', { name: 'Transcribe again' }).props.accessibilityHint).toBe(
      'The summary is made again afterwards',
    );
    for (const name of ['Share transcript', 'Rename', 'Delete recording']) {
      expect(screen.getByRole('button', { name })).toBeOnTheScreen();
    }
  });

  it('sheet: renders nothing when closed', async () => {
    await mount(<RecordingMenuSheet {...props({ open: false })} />);
    expect(screen.queryByText('Rename')).toBeNull();
  });

  it('screen: Copy summary and Share summary use the summary text, and close the sheet', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    const repo = createFakeRecordingsRepo();
    const api = createFakeRecordingsApi();
    const base: NewRecording = {
      sourceKind: 'plaud',
      sourceName: 'Plaud',
      externalId: 'x',
      title: 'Weekly planning',
      recordedAt: '2026-12-03T10:00:00+07:00',
      durationMs: 1_915_000,
      audioUri: 'file:///a.m4a',
      mimeType: 'audio/mp4',
    };
    await repo.add(base);
    await repo.update('rec-1', { serverId: 'srv-1' });
    const card = golden('summary-card-ready');
    api.summaries.set('srv-1', card);
    const speakers = createFakeSpeakersApi();
    await render(
      <ToastProvider>
        <ServicesProvider
          overrides={withSessionAuth(createFakeSessionStore(), {
            repo,
            pipeline: createFakePipeline(),
            api,
            speakers,
          })}
        >
          <RecordingScreen />
        </ServicesProvider>
      </ToastProvider>,
    );
    await screen.findByText('Meeting · detected');
    await fireEvent.press(screen.getByLabelText('More'));
    const row = await screen.findByText('Copy summary');
    await fireEvent.press(row);
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(card.copyText);
    expect(screen.queryByTestId('recording-menu')).toBeNull();
    await fireEvent.press(screen.getByLabelText('More'));
    const shareRow = await screen.findByText('Share summary');
    await fireEvent.press(shareRow);
    expect(share).toHaveBeenCalledWith({ message: card.copyText });
  });
});
