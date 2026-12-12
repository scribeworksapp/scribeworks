import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { FlatList } from 'react-native';
import { space } from '../../../theme';
import { createFakeSpeakersApi } from '../../../core/speakers/fakeSpeakersApi';
import type { RecordingSpeakers, SpeakerRow } from '../../../core/speakers/SpeakersApi';
import type { TranscriptRow } from '../cleanup/cleanSegments';
import { IdentifyingLine } from './IdentifyingLine';
import { SpeakersTranscript } from './SpeakersTranscript';

async function fakeView(): Promise<RecordingSpeakers> {
  return createFakeSpeakersApi().get('server-1');
}

async function mount(
  view: RecordingSpeakers,
  over: Partial<Parameters<typeof SpeakersTranscript>[0]> = {},
) {
  const onSeek = jest.fn();
  const onName = jest.fn();
  await render(
    <SpeakersTranscript
      view={view}
      playheadMs={0}
      playingIndex={-1}
      onSeek={onSeek}
      onName={onName}
      {...over}
    />,
  );
  return { onSeek, onName };
}

const cleanRow = (index: number, over: Partial<TranscriptRow> = {}): TranscriptRow => ({
  index,
  startMs: index * 14_000,
  text: `Clean ${index + 1}.`,
  paragraphStart: false,
  fixes: [],
  ...over,
});

describe('SpeakersTranscript', () => {
  afterEach(() => jest.restoreAllMocks());

  it('Chips_ShouldShowEachSpeakerWithShare', async () => {
    const view = await fakeView();
    await mount(view);

    for (const row of view.speakers.rows) {
      const chip = screen.getByTestId(`speaker-chip-${row.id}`);
      const name = row.name ? row.name.split(' ')[0] : `Speaker ${row.number}`;
      expect(chip).toHaveTextContent(new RegExp(name));
      // An unnamed speaker's chip is the label alone, as in the mock-up (P10).
      if (row.name) expect(chip).toHaveTextContent(new RegExp(`${row.sharePct}%`));
      else expect(chip).not.toHaveTextContent(/%/);
      expect(chip.props.accessibilityLabel).toContain(row.label);
    }
  });

  it('Chips_Tap_ShouldScrollToThatSpeakersNextTurnAfterThePlayhead', async () => {
    const spy = jest.spyOn(FlatList.prototype, 'scrollToIndex').mockImplementation(() => undefined);
    // Turns are one line each: speaker-1 at 0 and 28 s, so after 5 s the next is turn 2.
    await mount(await fakeView(), { playheadMs: 5_000 });

    await fireEvent.press(screen.getByTestId('speaker-chip-speaker-1'));

    expect(spy).toHaveBeenCalledWith({ index: 2, animated: true });
  });

  it('Turns_ShouldShowAvatarNameAndLines', async () => {
    await mount(await fakeView(), { playingIndex: 1 });

    // The avatars sit in the chips; a turn starts with the tinted name (D2).
    expect(screen.getAllByTestId('speaker-avatar')).toHaveLength(4);
    expect(screen.getAllByTestId('speaker-name-speaker-2')[0]).toHaveTextContent(/Lena Fischer/);
    expect(screen.getByText('Line 1.')).toBeTruthy();
    expect(screen.getByTestId('speaker-line-1').props.accessibilityState.selected).toBe(true);
    expect(screen.getByTestId('speaker-line-0').props.accessibilityState.selected).toBe(false);
  });

  it('Turns_TimeColumn_ShouldBeSizedToTheLongestTimeInTheWholeList', async () => {
    // D5: an hour-long recording gives every turn the 56 dp column, not just the turn that passes the hour.
    const view = await fakeView();
    const last = view.segments.length - 1;
    const segments = view.segments.map((line, i) =>
      i === last ? { ...line, startMs: 3_600_000 } : line,
    );
    await mount({ ...view, segments });

    expect(within(screen.getByTestId('speaker-line-0')).getByText(/^0:00/)).toHaveStyle({
      width: 56,
    });
  });

  it('Turns_PlayingPosition_ShouldHighlightTheLineAtThatPositionNotTheOneWithThatIndex', async () => {
    const view = await fakeView();
    // A split line gets a higher index than its neighbours, so index and position part ways.
    view.segments = view.segments.map((s) => ({ ...s, index: s.index + 10 }));
    await mount(view, { playingIndex: 1 });

    expect(screen.getByTestId('speaker-line-11').props.accessibilityState.selected).toBe(true);
    expect(screen.getByTestId('speaker-line-10').props.accessibilityState.selected).toBe(false);
  });

  it('Turns_TapALine_ShouldCallOnSeek', async () => {
    const { onSeek } = await mount(await fakeView());

    await fireEvent.press(screen.getByTestId('speaker-line-1'));

    expect(onSeek).toHaveBeenCalledWith(14_000);
  });

  it('Turns_LongPressALine_ShouldCallOnLineLongPressWithTheLine', async () => {
    const onLineLongPress = jest.fn();
    await mount(await fakeView(), { onLineLongPress });

    await fireEvent(screen.getByTestId('speaker-line-1'), 'longPress');

    expect(onLineLongPress).toHaveBeenCalledWith({ index: 1, startMs: 14_000, text: 'Line 2.' });
  });

  it('Turns_TapAName_ShouldCallOnName', async () => {
    const { onName } = await mount(await fakeView());

    await fireEvent.press(screen.getAllByTestId('speaker-name-speaker-3')[0]);

    expect(onName).toHaveBeenCalledWith('speaker-3');
    expect(screen.getAllByLabelText('Name Speaker 3').length).toBeGreaterThan(0);
  });

  it('Turns_WithoutOnName_ShouldShowNamesAsPlainText', async () => {
    const view = await fakeView();
    await render(
      <SpeakersTranscript view={view} playheadMs={0} playingIndex={-1} onSeek={jest.fn()} />,
    );

    const name = screen.getAllByTestId(`speaker-name-${view.speakers.rows[0].id}`)[0];

    expect(name.props.onPress).toBeUndefined();
    expect(screen.queryByText('Name')).not.toBeOnTheScreen();
  });

  it('Turns_AboveSixSpeakers_ShouldUseGreyNumberedAvatars', async () => {
    const view = await fakeView();
    const rows: SpeakerRow[] = Array.from({ length: 7 }, (_, i) => ({
      ...view.speakers.rows[0],
      id: `s${i + 1}`,
      number: i + 1,
      name: null,
      label: `Speaker ${i + 1}`,
      initials: String(i + 1),
      tint: i + 1 > 6 ? 0 : i + 1,
    }));
    const segments = rows.map((r, i) => ({
      ...view.segments[0],
      index: i,
      startMs: i * 1000,
      endMs: i * 1000 + 1000,
      speakerId: r.id,
    }));
    await mount({ ...view, speakers: { ...view.speakers, rows }, segments });

    const seventh = screen.getByTestId('speaker-name-s7');
    expect(seventh).toHaveTextContent(/7/);
    expect(seventh).toHaveTextContent(/Speaker 7/);
  });
});

describe('IdentifyingLine', () => {
  it.each(['queued', 'running'] as const)(
    'IdentifyingLine_WhenQueuedOrRunning_ShouldSayIdentifyingSpeakers (%s)',
    async (state) => {
      await render(<IdentifyingLine state={state} />);
      expect(screen.getByText(/Identifying speakers/)).toBeTruthy();
    },
  );

  it('says speakers could not be identified and to retry on the web when failed', async () => {
    await render(<IdentifyingLine state="failed" />);
    expect(screen.getByText(/couldn't be identified.*web/)).toBeTruthy();
  });

  describe('with clean lines', () => {
    it('Clean_ShouldShowTheCleanTextBySegmentIndexAndKeepNamesAndTimes', async () => {
      const view = await fakeView();
      // The clean map has no entry for line 1: it shows its raw text.
      const cleanLines = new Map([
        [0, cleanRow(0)],
        [2, cleanRow(2)],
      ]);
      await mount(view, { cleanLines });

      expect(screen.getByText('Clean 1.')).toBeTruthy();
      expect(screen.queryByText('Line 1.')).toBeNull();
      expect(screen.getByText('Line 2.')).toBeTruthy();
      expect(screen.getAllByTestId('speaker-name-speaker-2')[0]).toHaveTextContent(/Lena Fischer/);
      expect(within(screen.getByTestId('speaker-line-2')).getByText(/^0:28/)).toBeTruthy();
    });

    it('Clean_AFix_ShouldHaveTheDottedUnderline', async () => {
      const text = 'We use kubectl daily.';
      const fixes = [{ start: 7, end: 14, heardAs: 'cube', writeAs: 'kubectl', listLabel: 'x' }];
      await mount(await fakeView(), { cleanLines: new Map([[0, cleanRow(0, { text, fixes })]]) });

      expect(screen.getByText('kubectl')).toHaveStyle({ textDecorationStyle: 'dotted' });
      expect(screen.getByText('We use ', { exact: false })).toBeTruthy();
    });

    it('Clean_ParagraphStart_ShouldGapOnlyWhenNotTheFirstLineOfItsTurn', async () => {
      const view = await fakeView();
      const segments = view.segments.map((s, i) => ({
        ...s,
        speakerId: i < 2 ? 'speaker-1' : s.speakerId,
      }));
      const cleanLines = new Map([0, 1].map((i) => [i, cleanRow(i, { paragraphStart: true })]));
      await mount({ ...view, segments }, { cleanLines });

      expect(screen.getByTestId('speaker-line-0')).not.toHaveStyle({ marginTop: 16 });
      expect(screen.getByTestId('speaker-line-1')).toHaveStyle({ marginTop: space.m });
    });

    it('Clean_ALineWithALanguageTag_ShouldShowTheTagAndReadOutTheTextOnScreen', async () => {
      const view = await fakeView();
      const segments = view.segments.map((s, i) => ({ ...s, languageTag: i === 0 ? 'TH' : null }));
      await mount({ ...view, segments }, { cleanLines: new Map([[0, cleanRow(0)]]) });

      expect(screen.getAllByText('TH')).toHaveLength(1);
      expect(screen.getByTestId('speaker-line-0').props.accessibilityLabel).toMatch(
        /, Clean 1\., Thai$/,
      );
    });

    it('Clean_LongPress_ShouldPassTheTextOnScreen', async () => {
      const onLineLongPress = jest.fn();
      await mount(await fakeView(), { onLineLongPress, cleanLines: new Map([[1, cleanRow(1)]]) });

      await fireEvent(screen.getByTestId('speaker-line-1'), 'longPress');

      expect(onLineLongPress).toHaveBeenCalledWith({ index: 1, startMs: 14_000, text: 'Clean 2.' });
    });
  });
});
