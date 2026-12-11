import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { useAudioPlayer } from 'expo-audio';
import { createFakePipeline } from '../../core/pipeline/fakePipeline';
import { createFakeRecordingsRepo } from '../../core/recordings/fakeRecordingsRepo';
import { createFakeSpeakersApi } from '../../core/speakers/fakeSpeakersApi';
import type { NewRecording, RecordingsRepo } from '../../core/recordings/RecordingsRepo';
import type { SpeakerRow } from '../../core/speakers/SpeakersApi';
import type { SummaryCard } from '../../core/summary/types';
import { ApiFailure } from '../../core/upload/RecordingsApi';
import { createFakeRecordingsApi } from '../../core/upload/fakeUpload';
import { ServicesProvider } from '../../services/ServicesProvider';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { withSessionAuth } from '../../testing/withSessionAuth';
import { RecordingScreen } from './RecordingScreen';
import { SummaryTab } from './summary/SummaryTab';

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn() }),
  useLocalSearchParams: () => ({ id: 'rec-1' }),
  useIsFocused: () => true,
}));

// The goldens are the shape: read at run time, as the other specs do.
const golden = (name: string): SummaryCard =>
  JSON.parse(
    readFileSync(join(__dirname, '../../../../contracts/summaries', `${name}.json`), 'utf8'),
  ) as SummaryCard;

const base: NewRecording = {
  sourceKind: 'plaud',
  sourceName: 'Recorder',
  externalId: 'x',
  title: 'Weekly planning',
  recordedAt: '2026-12-03T10:00:00+07:00',
  durationMs: 1_915_000,
  audioUri: 'file:///a.m4a',
  mimeType: 'audio/mp4',
};

async function setup(card: SummaryCard | Error | null, serverId: string | null = 'srv-1') {
  const repo: RecordingsRepo = createFakeRecordingsRepo();
  const api = createFakeRecordingsApi();
  const getSummary = jest.spyOn(api, 'getSummary');
  await repo.add(base);
  if (serverId) await repo.update('rec-1', { serverId });
  await repo.appendSegments('rec-1', [
    { startMs: 0, endMs: 700_000, text: 'Opening line' },
    { startMs: 700_000, endMs: 800_000, text: 'Hash of the audio' },
    { startMs: 800_000, endMs: 900_000, text: 'Last line' },
  ]);
  // Speakers stay offline, so the transcript tab is the plain list these tests read (SCR-5 owns the speakers view).
  const speakers = createFakeSpeakersApi();
  speakers.failWith('get', new ApiFailure('offline'));
  if (card instanceof Error) getSummary.mockRejectedValue(card);
  else if (card) api.summaries.set('srv-1', card);
  await render(
    <ServicesProvider
      overrides={withSessionAuth(createFakeSessionStore(), {
        repo,
        api,
        pipeline: createFakePipeline(),
        speakers,
      })}
    >
      <RecordingScreen />
    </ServicesProvider>,
  );
  return { api, getSummary };
}

describe('recording', () => {
  beforeEach(() => jest.clearAllMocks());

  it('recording: summary tab shows sections', async () => {
    await setup(golden('summary-card-ready'));
    expect(await screen.findByText('Meeting · detected')).toBeOnTheScreen();
    expect(screen.getByText(/The team agreed to ship/)).toBeOnTheScreen();
    expect(screen.getByText('Key points')).toBeOnTheScreen();
    expect(screen.getByText('Decisions')).toBeOnTheScreen();
    expect(screen.getByText('Action items')).toBeOnTheScreen();
    expect(screen.getByTestId('summary-template-chip')).toBeOnTheScreen();
    expect(screen.getByText('12:18')).toBeOnTheScreen();
    expect(screen.getByText(/Match imports on a hash/)).toBeOnTheScreen();
    expect(screen.queryByText('Opening line')).toBeNull();
  });

  it('recording: owner chip shows the speaker, plain text without one', async () => {
    const page = JSON.parse(
      readFileSync(
        join(__dirname, '../../../../contracts/speakers/recording-page-speakers.json'),
        'utf8',
      ),
    ) as { speakers: { rows: SpeakerRow[] } };
    const card = golden('summary-card-ready-owners');
    const owned = card.sections.flatMap((s) => s.items).filter((i) => i.ownerSpeakerId);
    expect(owned).toHaveLength(1);
    await render(
      <SummaryTab
        serverId="srv-1"
        card={card}
        loading={false}
        onSeek={jest.fn()}
        speakers={page.speakers.rows}
      />,
    );
    expect(screen.getAllByTestId('summary-owner-chip')).toHaveLength(1);
    expect(screen.getByLabelText('Owner: Joel')).toBeOnTheScreen();
    expect(screen.getByText('J')).toBeOnTheScreen();
    expect(screen.getByText(/Fix the duplicate-import bug/)).toBeOnTheScreen();
    // Without the speakers the same item falls back to the owner's name as text.
    await screen.rerender(
      <SummaryTab serverId="srv-1" card={card} loading={false} onSeek={jest.fn()} />,
    );
    expect(screen.queryByTestId('summary-owner-chip')).toBeNull();
    expect(screen.getByText(/Fix the duplicate-import bug/)).toHaveTextContent(/Joel/);
  });

  it('recording: failed summary keeps the failed state', async () => {
    const card = golden('summary-card-failed');
    await setup(card);
    await fireEvent.press(await screen.findByText('Summary'));
    expect(await screen.findByText(card.stateLabel)).toBeOnTheScreen();
    expect(screen.queryByTestId('summary-progress')).toBeNull();
  });

  it('recording: time switches to transcript and seeks', async () => {
    await setup(golden('summary-card-ready'));
    await fireEvent.press(await screen.findByLabelText('Play from 12:18'));
    const player = jest.mocked(useAudioPlayer).mock.results[0]?.value;
    expect(player.seekTo).toHaveBeenCalledWith(738);
    expect(player.play).toHaveBeenCalled();
    expect(await screen.findByText('Hash of the audio')).toBeOnTheScreen();
    expect(screen.queryByText('Key points')).toBeNull();
  });

  it('recording: progress shows part 3 of 5 in words', async () => {
    await setup(golden('summary-card-running'));
    expect(await screen.findByText('Summarising part 3 of 5')).toBeOnTheScreen();
    expect(screen.getByLabelText('Part 2 done')).toBeOnTheScreen();
    expect(screen.getByText('2 ✓')).toBeOnTheScreen();
    expect(screen.getByLabelText('Part 3 in progress')).toBeOnTheScreen();
    expect(screen.getByLabelText('Part 5')).toBeOnTheScreen();
    // The template is named once, not as a name plus the server's detail line.
    expect(screen.getAllByText(/Lecture/)).toHaveLength(1);
    expect(screen.getByText(/Closing the app doesn't stop it/)).toBeOnTheScreen();
  });

  it('recording: progress polls while a summary is running and stops when ready', async () => {
    jest.useFakeTimers();
    try {
      const { api, getSummary } = await setup(golden('summary-card-running'));
      await screen.findByText('Summarising part 3 of 5');
      api.summaries.set('srv-1', golden('summary-card-ready'));
      await act(async () => {
        await jest.advanceTimersByTimeAsync(3000);
      });
      expect(await screen.findByText('Meeting · detected')).toBeOnTheScreen();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(10_000);
      });
      expect(getSummary).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it('recording: not uploaded shows no fetch', async () => {
    const { getSummary } = await setup(null, null);
    await fireEvent.press(screen.getByText('Summary'));
    expect(await screen.findByText('Not uploaded yet')).toBeOnTheScreen();
    expect(getSummary).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText('More'));
    expect(screen.queryByText('Copy summary')).toBeNull();
  });

  it('recording: offline shows the transcript and a retry line', async () => {
    const { getSummary } = await setup(new ApiFailure('offline'));
    expect(await screen.findByText('Opening line')).toBeOnTheScreen();
    expect(await screen.findByText(/Can't reach your server/)).toBeOnTheScreen();
    getSummary.mockResolvedValue(golden('summary-card-ready'));
    await fireEvent.press(screen.getByText('Try again'));
    await waitFor(() => expect(screen.queryByText(/Can't reach your server/)).toBeNull());
    expect(await screen.findByText('Meeting · detected')).toBeOnTheScreen();
  });

  it('recording: not set up shows the S14 words', async () => {
    const card: SummaryCard = {
      ...golden('summary-card-not-set-up'),
      canSetUp: false,
      stateDetail:
        "Summaries aren't set up on this server. Joel, your admin, can turn them on in Settings.",
    };
    await setup(card);
    await fireEvent.press(await screen.findByText('Summary'));
    expect(
      await screen.findByText(
        "Summaries aren't set up on this server. Joel, your admin, can turn them on in Settings.",
      ),
    ).toBeOnTheScreen();
  });
});
