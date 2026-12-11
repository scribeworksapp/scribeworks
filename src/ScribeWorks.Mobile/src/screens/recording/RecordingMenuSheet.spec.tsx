import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Platform, Share } from 'react-native';
import { createFakePipeline } from '../../core/pipeline/fakePipeline';
import { createFakeRecordingsRepo } from '../../core/recordings/fakeRecordingsRepo';
import type { NewRecording } from '../../core/recordings/RecordingsRepo';
import { createFakeSpeakersApi } from '../../core/speakers/fakeSpeakersApi';
import type { SummaryCard } from '../../core/summary/types';
import { createFakeRecordingsApi } from '../../core/upload/fakeUpload';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../theme/Toast';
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

// Jest's Modal never calls onDismiss. Jest draws no Modal once it is closed, so a screen test takes it while open.
const modalDismiss = (): (() => void) | undefined =>
  screen.container.queryAll((i) => i.type === 'Modal')[0]?.props.onDismiss;
const dismiss = (onDismiss = modalDismiss()) => act(async () => onDismiss?.());

const noop = () => undefined;
const props = (over: Partial<RecordingMenuSheetProps> = {}): RecordingMenuSheetProps => ({
  open: true,
  onClose: noop,
  hasSummary: true,
  hasTranscript: true,
  hasAudio: true,
  sendToWebhooks: true,
  webhookSummary: null,
  webhookError: null,
  onCopySummary: noop,
  onShareSummary: noop,
  onShareTranscript: noop,
  onRename: noop,
  onTranscribeAgain: noop,
  onDetails: noop,
  onSendToWebhooksChange: noop,
  onDelete: noop,
  ...over,
});

describe('RecordingMenuSheet', () => {
  it('sheet: shows every row, the sub-lines and the footer', async () => {
    await render(<RecordingMenuSheet {...props()} />);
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
    await render(
      <RecordingMenuSheet
        {...props({ hasSummary: false, hasTranscript: false, hasAudio: false })}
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
    await render(
      <RecordingMenuSheet
        {...props({ onClose: () => calls.push('close'), onDetails: () => calls.push('details') })}
      />,
    );

    await fireEvent.press(screen.getByText('Details'));
    await dismiss();

    expect(calls).toContain('details');
  });

  it('sheet: each row calls its own handler', async () => {
    const calls: string[] = [];
    await render(
      <RecordingMenuSheet
        {...props({
          onCopySummary: () => calls.push('copy'),
          onShareSummary: () => calls.push('shareSummary'),
          onShareTranscript: () => calls.push('shareTranscript'),
          onRename: () => calls.push('rename'),
          onTranscribeAgain: () => calls.push('again'),
          onDelete: () => calls.push('delete'),
          onClose: () => calls.push('close'),
          onSendToWebhooksChange: (send) => calls.push(`webhooks:${send}`),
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
      await dismiss();
    }
    await fireEvent(screen.getByLabelText('Send to webhooks'), 'valueChange', false);
    await fireEvent.press(screen.getByLabelText('Close menu'));
    // Each row closes the sheet first, then runs its action once the Modal has dismissed.
    expect(calls).toEqual([
      'close',
      'copy',
      'close',
      'shareSummary',
      'close',
      'shareTranscript',
      'close',
      'rename',
      'close',
      'again',
      'close',
      'delete',
      'webhooks:false',
      'close',
    ]);
  });

  it('sheet: on iOS a row closes the sheet first and runs after the Modal has dismissed', async () => {
    const calls: string[] = [];
    await render(
      <RecordingMenuSheet
        {...props({ onClose: () => calls.push('close'), onDelete: () => calls.push('delete') })}
      />,
    );
    await fireEvent.press(screen.getByText('Delete recording'));
    expect(calls).toEqual(['close']);
    await dismiss();
    expect(calls).toEqual(['close', 'delete']);
    await dismiss();
    expect(calls).toEqual(['close', 'delete']);
  });

  it('sheet: on Android a row closes and runs at once, as Modal has no onDismiss there', async () => {
    const os = Platform.OS;
    Platform.OS = 'android';
    try {
      const calls: string[] = [];
      await render(
        <RecordingMenuSheet
          {...props({ onClose: () => calls.push('close'), onRename: () => calls.push('rename') })}
        />,
      );
      await fireEvent.press(screen.getByText('Rename'));
      expect(calls).toEqual(['close', 'rename']);
    } finally {
      Platform.OS = os;
    }
  });

  it('sheet: every row has the label and its sub-line as the hint', async () => {
    await render(<RecordingMenuSheet {...props()} />);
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
    await render(<RecordingMenuSheet {...props({ open: false })} />);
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
    const onDismiss = modalDismiss();
    await fireEvent.press(row);
    await dismiss(onDismiss);
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(card.copyText);
    expect(screen.queryByTestId('recording-menu')).toBeNull();
    await fireEvent.press(screen.getByLabelText('More'));
    const shareRow = await screen.findByText('Share summary');
    const onDismissShare = modalDismiss();
    await fireEvent.press(shareRow);
    await dismiss(onDismissShare);
    expect(share).toHaveBeenCalledWith({ message: card.copyText });
  });
});
