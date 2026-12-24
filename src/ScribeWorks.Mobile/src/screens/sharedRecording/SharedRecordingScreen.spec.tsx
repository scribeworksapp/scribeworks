import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Share } from 'react-native';
import { useAudioPlayer } from 'expo-audio';
import type { RecordingSpeakers } from '../../core/speakers/SpeakersApi';
import type { SummaryCard } from '../../core/summary/types';
import { createFakeSpeakersApi } from '../../core/speakers/fakeSpeakersApi';
import type { ServerRecordingPage } from '../../core/upload/RecordingsApi';
import { createFakeRecordingsApi } from '../../core/upload/fakeUpload';
import { ApiFailure, type RecordingsApi } from '../../core/upload/RecordingsApi';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { ServicesProvider } from '../../services/ServicesProvider';
import { SharedRecordingScreen } from './SharedRecordingScreen';

jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));

const golden = (folder: string, name: string) =>
  JSON.parse(
    readFileSync(join(__dirname, '../../../../contracts', folder, `${name}.json`), 'utf8'),
  );

const mockBack = jest.fn();
let mockId = 'shared-1';
let mockPreview: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack }),
  useLocalSearchParams: () => ({ id: mockId, ...mockPreview }),
  Stack: {
    // The nav bar: the screen's title and what it puts at the right.
    Screen: ({ options }: { options?: { title?: string; headerRight?: () => unknown } }) => {
      const { Text, View } = jest.requireActual('react-native');
      return (
        <View testID="nav-bar">
          <Text testID="nav-title">{options?.title}</Text>
          {options?.headerRight?.() as never}
        </View>
      );
    },
  },
}));

const session = createFakeSessionStore({
  serverUrl: 'https://scribe.example.com',
  secret: 'swd_secret',
  deviceId: 'd1',
  me: { signedIn: true, state: 'approved' } as never,
});

async function setup(api: RecordingsApi = createFakeRecordingsApi()) {
  await render(
    <ServicesProvider overrides={{ api, session }}>
      <SharedRecordingScreen />
    </ServicesProvider>,
  );
  return api;
}

describe('shared recording', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockId = 'shared-1';
    mockPreview = {};
  });

  it('SharedRecordingScreen: the first frame shows the row it was opened from, with grey lines (SCR-1204)', async () => {
    mockPreview = {
      title: 'Design review',
      ownerName: 'Ana Silva',
      recordedLabel: 'Tue 12:44',
      lengthLabel: '41 min',
    };
    await setup({ ...createFakeRecordingsApi(), getRecording: () => new Promise(() => undefined) });
    expect(screen.getByTestId('nav-title')).toHaveTextContent('Design review');
    expect(screen.getByText('Ana Silva · Tue 12:44 · 41 min')).toBeOnTheScreen();
    expect(screen.getByText('View only')).toBeOnTheScreen();
    expect(screen.getByTestId('transcript-placeholders')).toBeOnTheScreen();
  });

  it('SharedRecordingScreen: a deep link without a preview loads with no header yet', async () => {
    await setup({ ...createFakeRecordingsApi(), getRecording: () => new Promise(() => undefined) });
    expect(screen.queryByTestId('nav-title')).toBeNull();
    expect(screen.queryByTestId('transcript-placeholders')).toBeNull();
  });

  it('SharedRecordingScreen: the View only pill keeps its width (SCR-1204)', async () => {
    await setup();
    expect(await screen.findByTestId('view-only-pill')).toHaveStyle({ flexShrink: 0 });
  });

  it('shows the owner and the transcript', async () => {
    await setup();
    expect(await screen.findByText('Okay, let us start.')).toBeOnTheScreen();
    expect(screen.getByTestId('shared-banner')).toHaveTextContent(/Mia Chen/);
    expect(screen.queryByTestId('shared-owner')).not.toBeOnTheScreen();
    expect(screen.getByText('Voice note.m4a')).toBeOnTheScreen();
  });

  it('says whose recording it is and that it is view only', async () => {
    await setup();
    await screen.findByText('Okay, let us start.');
    expect(screen.getByTestId('shared-banner')).toHaveTextContent(/Mia Chen/);
    expect(screen.getByTestId('shared-banner')).toHaveTextContent(/View only/);
    expect(screen.getByLabelText('Shared by Mia Chen, view only')).toBeOnTheScreen();
  });

  it('streams the server audio with its bearer header', async () => {
    await setup();
    await screen.findByText('Okay, let us start.');
    expect(useAudioPlayer).toHaveBeenLastCalledWith(
      {
        uri: 'https://scribe.example.com/api/app/recordings/shared-1/audio',
        headers: { Authorization: 'Bearer fake-secret' },
      },
      { updateInterval: 250 },
    );
  });

  it('offers only Share transcript in the menu when there is no summary', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await setup();
    await screen.findByText('Okay, let us start.');
    // No tabs, and the screen's buttons are Play, More and the transcript line.
    expect(screen.queryByTestId('recording-tabs')).not.toBeOnTheScreen();
    const names = () =>
      screen.getAllByRole('button').map(
        (b) =>
          b.props.accessibilityLabel ??
          within(b)
            .queryAllByText(/./)
            .map((t) => t.props.children)
            .join(' '),
      );
    expect(names()).toEqual(['More', '0:00 Okay, let us start.', 'Play']);
    await fireEvent.press(screen.getByLabelText('More'));
    const menu = within(screen.getByTestId('shared-recording-menu'));
    expect(menu.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual([
      'Share transcript',
    ]);
    await fireEvent.press(menu.getByLabelText('Share transcript'));
    expect(share).toHaveBeenCalledWith({ message: 'Voice note.m4a\n\nOkay, let us start.' });
  });

  async function withPage(change: (page: ServerRecordingPage) => ServerRecordingPage) {
    const real = createFakeRecordingsApi();
    await setup({ ...real, getRecording: async (id) => change(await real.getRecording(id)) });
  }

  const ready = (page: ServerRecordingPage): ServerRecordingPage => ({
    ...page,
    summary: {
      ...page.summary,
      state: 'ready',
      template: { id: 'meeting', label: 'Meeting' } as never,
      madeLabel: 'Made 4 Dec',
      overview: 'They agreed the plan.',
      sections: [
        {
          heading: 'Decisions',
          items: [
            { text: 'Ship on Friday', owner: null, noOwnerSaid: false, atMs: null, atLabel: null },
          ],
        },
      ],
      copyText: 'Summary text',
    },
  });

  it('a ready summary opens on the Summary tab, read only, with no edit controls', async () => {
    await withPage(ready);
    expect(await screen.findByText('They agreed the plan.')).toBeOnTheScreen();
    expect(screen.getByText('Decisions')).toBeOnTheScreen();
    expect(screen.getByTestId('summary-read-only')).toHaveTextContent(/Read only/);
    expect(screen.queryByText(/Regenerate|Edit|Try again|Summarise/)).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('tab', { name: 'Transcript' }));
    expect(screen.getByText('Okay, let us start.')).toBeOnTheScreen();
  });

  it('a summary waiting for the model keeps the Summary tab for a viewer, with its progress', async () => {
    await withPage((page) => ({
      ...page,
      summary: { ...page.summary, state: 'waiting', stateLabel: 'Waiting for the model' },
    }));
    expect(await screen.findByTestId('summary-progress')).toBeOnTheScreen();
    expect(screen.getByRole('tab', { name: 'Summary' })).toBeOnTheScreen();
  });

  it('SharedRecordingScreen: the template label sits in the tab row on the Summary tab only', async () => {
    await withPage(ready);
    const tabs = await screen.findByTestId('recording-tabs');
    expect(screen.getByTestId('summary-template-chip')).toHaveTextContent('Meeting');
    expect(tabs).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('tab', { name: 'Transcript' }));
    expect(screen.queryByTestId('summary-template-chip')).not.toBeOnTheScreen();
  });

  it('the menu offers Copy summary and Share summary with the card text', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await withPage(ready);
    await screen.findByText('They agreed the plan.');
    await fireEvent.press(screen.getByLabelText('More'));
    const menu = within(screen.getByTestId('shared-recording-menu'));
    expect(menu.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual([
      'Copy summary',
      'Share summary',
      'Share transcript',
    ]);
    await fireEvent.press(menu.getByLabelText('Copy summary'));
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith('Summary text');
    await fireEvent.press(screen.getByLabelText('More'));
    await fireEvent.press(
      within(screen.getByTestId('shared-recording-menu')).getByLabelText('Share summary'),
    );
    expect(share).toHaveBeenCalledWith({ message: 'Summary text' });
  });

  it.each(['none', 'failed', 'notSetUp', 'tooShort'] as const)(
    'a %s summary has no tabs and opens on the transcript',
    async (state) => {
      await withPage((page) => ({ ...page, summary: { ...page.summary, state } }));
      expect(await screen.findByText('Okay, let us start.')).toBeOnTheScreen();
      expect(screen.queryByTestId('recording-tabs')).not.toBeOnTheScreen();
      expect(screen.queryByTestId('summary-read-only')).not.toBeOnTheScreen();
    },
  );

  it('speaker names show per turn and are not pressable', async () => {
    const view = await createFakeSpeakersApi().get('server-1');
    await withPage((page) => ({
      ...page,
      speakers: view.speakers,
      segments: view.segments,
    }));
    const first = view.speakers.rows[0];
    expect((await screen.findAllByText(first.label)).length).toBeGreaterThan(0);
    const names = screen.getAllByTestId(`speaker-name-${first.id}`);
    expect(names[0].props.onPress).toBeUndefined();
    expect(screen.queryByText('Name')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText(`Name ${first.label}`)).not.toBeOnTheScreen();
  });

  it('an unknown speaker state shows the speakers the server sent, with no finding line', async () => {
    const view = await createFakeSpeakersApi().get('server-1');
    await withPage((page) => ({
      ...page,
      speakers: { ...view.speakers, state: 'unknown' as const },
      segments: view.segments,
    }));
    const first = view.speakers.rows[0];
    expect((await screen.findAllByText(first.label)).length).toBeGreaterThan(0);
    expect(screen.getAllByTestId(`speaker-name-${first.id}`).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Finding speakers/)).not.toBeOnTheScreen();
  });

  it('SharedRecordingScreen: the menu opens in the shared sheet', async () => {
    await setup();
    await screen.findByText('Okay, let us start.');
    expect(screen.queryByTestId('shared-recording-menu')).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('More'));

    // The rows are the theme's SheetRows inside the one BottomSheet, which renders its body only while open.
    expect(
      within(screen.getByTestId('shared-recording-menu')).getByLabelText('Share transcript'),
    ).toBeOnTheScreen();
  });

  it('SharedRecordingScreen: title is in the nav bar', async () => {
    await setup();
    await screen.findByText('Okay, let us start.');

    expect(within(screen.getByTestId('nav-bar')).getByTestId('nav-title')).toHaveTextContent(
      'Voice note.m4a',
    );
    expect(within(screen.getByTestId('nav-bar')).getByLabelText('More')).toBeOnTheScreen();
  });

  it('a transcript time is m:ss', async () => {
    await setup();
    expect(await screen.findByTestId('segment-0')).toBeOnTheScreen();
    expect(within(screen.getByTestId('segment-0')).getByText('0:00')).toBeOnTheScreen();
  });

  it('SharedRecordingScreen: the player clock is m:ss, like the mock-ups (SCR-1200)', async () => {
    await setup();
    const player = await screen.findByTestId('recording-player');
    expect(within(player).getByText('0:00')).toBeOnTheScreen();
    expect(within(player).queryByText(/^-?00:/)).toBeNull();
  });

  it('a summary with owners and times shows the owner chip and timestamps, read only', async () => {
    const card = golden('summaries', 'summary-card-ready-owners') as SummaryCard;
    const view = golden('speakers', 'recording-page-speakers') as RecordingSpeakers;
    await withPage((page) => ({
      ...page,
      speakers: view.speakers,
      segments: view.segments,
      summary: card,
    }));
    expect(await screen.findByText(card.overview as string)).toBeOnTheScreen();
    expect(screen.getByLabelText('Owner: Joel')).toBeOnTheScreen();
    expect(screen.getByTestId('summary-read-only')).toBeOnTheScreen();
    const timed = card.sections.flatMap((s) => s.items).find((i) => i.atLabel);
    expect(screen.getAllByText(timed?.atLabel as string).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Regenerate|Try again|Summarise/)).not.toBeOnTheScreen();
  });

  it('a running summary opens on the Summary tab with its progress and no copy actions', async () => {
    const card = golden('summaries', 'summary-card-running') as SummaryCard;
    await withPage((page) => ({ ...page, summary: card }));
    expect(await screen.findByTestId('summary-progress')).toBeOnTheScreen();
    expect(screen.getByRole('tab', { name: 'Summary' })).toBeOnTheScreen();
    expect(screen.queryByTestId('summary-read-only')).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('More'));
    expect(screen.queryByLabelText('Copy summary')).not.toBeOnTheScreen();
  });

  it('tap a later line seeks to its start', async () => {
    const real = createFakeRecordingsApi();
    const api: RecordingsApi = {
      ...real,
      getRecording: async (id) => {
        const page = await real.getRecording(id);
        return {
          ...page,
          segments: [
            ...page.segments,
            {
              index: 1,
              startMs: 12_500,
              endMs: 15_000,
              timeLabel: '00:00:12',
              text: 'Second line',
              speakerId: null,
            },
          ],
        };
      },
    };
    await setup(api);
    await screen.findByText('Second line');
    await fireEvent.press(screen.getByTestId('segment-1'));
    expect(jest.mocked(useAudioPlayer).mock.results.at(-1)?.value.seekTo).toHaveBeenCalledWith(
      12.5,
    );
  });

  it('a refused session is re-checked', async () => {
    const api = createFakeRecordingsApi();
    api.getRecording = async () => {
      throw new ApiFailure('unauthorized', 401);
    };
    const me = jest.spyOn(api, 'me');
    await setup(api);
    await waitFor(() => expect(me).toHaveBeenCalled());
  });

  it('a 404 says access is gone, with Back', async () => {
    mockId = 'gone';
    await setup();
    expect(
      await screen.findByText("You don't have access to this recording any more."),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Back'));
    expect(mockBack).toHaveBeenCalled();
  });

  it('offline shows the message and Try again reloads', async () => {
    const real = createFakeRecordingsApi();
    let offline = true;
    const api: RecordingsApi = {
      ...real,
      getRecording: async (id) => {
        if (offline) throw new ApiFailure('offline');
        return real.getRecording(id);
      },
    };
    await setup(api);
    expect(
      await screen.findByText("You're offline. Connect to the internet and try again."),
    ).toBeOnTheScreen();
    offline = false;
    await fireEvent.press(screen.getByText('Try again'));
    expect(await screen.findByText('Okay, let us start.')).toBeOnTheScreen();
  });

  it('shows the server languages in the header and the tag on a Thai line', async () => {
    const mixed = golden('recordings', 'recording-page-languages') as ServerRecordingPage;
    await withPage((page) => ({
      ...page,
      languages: mixed.languages,
      segments: mixed.segments,
      speakers: { ...page.speakers, state: 'none', rows: [] },
    }));
    expect(await screen.findByText(/· English, Thai$/)).toBeOnTheScreen();
    expect(screen.getAllByText('TH')).toHaveLength(2);
    expect(screen.getByTestId('segment-2').props.accessibilityLabel).toMatch(/, Thai$/);
    // The tag sits inside the line's text, straight after the words.
    expect(screen.getByText(/ใครเป็นเจ้าของข้อความหน้าร้านค้าบ้าง\s*TH$/)).toBeOnTheScreen();
    expect(screen.getByTestId('segment-0').props.accessibilityLabel).toBeUndefined();
  });

  it('draws no language when an older server sends none', async () => {
    await withPage((page) => {
      const older: Partial<ServerRecordingPage> = { ...page };
      delete older.languages;
      const segments = page.segments.map((seg) => {
        const bare: Partial<typeof seg> = { ...seg };
        delete bare.languageTag;
        return bare as typeof seg;
      });
      return { ...older, segments } as ServerRecordingPage;
    });
    expect(await screen.findByText('Okay, let us start.')).toBeOnTheScreen();
    expect(screen.queryByText('TH')).toBeNull();
    expect(screen.getByTestId('shared-banner')).not.toHaveTextContent(/English/);
  });
});
