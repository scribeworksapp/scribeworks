import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { useAudioPlayer } from 'expo-audio';
import type { SpeakerRow } from '../../core/speakers/SpeakersApi';
import type { SummaryCard } from '../../core/summary/types';
import { setupSummary as setup, summaryGolden as golden } from '../../test-support/recordingPage';
import { SummaryTab } from './summary/SummaryTab';

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn() }),
  useLocalSearchParams: () => ({ id: 'rec-1' }),
  useIsFocused: () => true,
  Stack: jest.requireActual('../../test-support/expoRouterStack').Stack,
}));

describe('recording', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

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
