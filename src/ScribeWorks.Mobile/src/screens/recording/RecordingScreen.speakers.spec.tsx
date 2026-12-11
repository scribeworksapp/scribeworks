import { act, render, screen, waitFor } from '@testing-library/react-native';
import { useAudioPlayer } from 'expo-audio';
import { createFakePipeline } from '../../core/pipeline/fakePipeline';
import { createFakeRecordingsRepo } from '../../core/recordings/fakeRecordingsRepo';
import type { NewRecording, RecordingsRepo } from '../../core/recordings/RecordingsRepo';
import { createFakeSpeakersApi } from '../../core/speakers/fakeSpeakersApi';
import type { RecordingSpeakers, SpeakersApi } from '../../core/speakers/SpeakersApi';
import { ApiFailure } from '../../core/upload/RecordingsApi';
import { ServicesProvider } from '../../services/ServicesProvider';
import type { SessionStore } from '../../core/session/SessionStore';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { signedInTestStore } from '../../testing/signedInTestSession';
import { withSessionAuth } from '../../testing/withSessionAuth';
import { createFakeLiveConnection } from '@scribeworks/core/testing';
import { RecordingScreen } from './RecordingScreen';
import type { IdentifyingLineProps } from './speakers/IdentifyingLine';
import type { NameSpeakerSheetProps } from './speakers/NameSpeakerSheet';
import type { NoSpeakersNoticeProps } from './speakers/NoSpeakersNotice';
import type { SpeakersTranscriptProps } from './speakers/SpeakersTranscript';

// What each placeholder was last given, so a spec can call its callbacks.
const mockProps: {
  transcript?: SpeakersTranscriptProps;
  line?: IdentifyingLineProps;
  sheet?: NameSpeakerSheetProps;
  notice?: NoSpeakersNoticeProps;
} = {};

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn() }),
  useLocalSearchParams: () => ({ id: 'rec-1' }),
  useIsFocused: () => true,
}));
jest.mock('./speakers/SpeakersTranscript', () => ({
  SpeakersTranscript: (props: SpeakersTranscriptProps) => {
    mockProps.transcript = props;
    return null;
  },
}));
jest.mock('./speakers/IdentifyingLine', () => ({
  IdentifyingLine: (props: IdentifyingLineProps) => {
    mockProps.line = props;
    return null;
  },
}));
jest.mock('./speakers/NameSpeakerSheet', () => ({
  NameSpeakerSheet: (props: NameSpeakerSheetProps) => {
    mockProps.sheet = props;
    return null;
  },
}));
jest.mock('./speakers/NoSpeakersNotice', () => ({
  NoSpeakersNotice: (props: NoSpeakersNoticeProps) => {
    mockProps.notice = props;
    return null;
  },
}));

const base: NewRecording = {
  sourceKind: 'plaud',
  sourceName: 'Recorder',
  externalId: 'x',
  title: 'Recorder · 5 Dec 07:15',
  recordedAt: '2026-12-05T07:15:00+07:00',
  durationMs: 60_000,
  audioUri: 'file:///a.m4a',
  mimeType: 'audio/mp4',
};

function viewIn(
  state: RecordingSpeakers['speakers']['state'],
  from: RecordingSpeakers,
): RecordingSpeakers {
  return { ...from, speakers: { ...from.speakers, state } };
}

async function setup({
  state = 'done',
  serverId = 'server-1' as string | null,
  audioUri = base.audioUri,
  failGet = false,
  getFailure,
  session = createFakeSessionStore(),
  live,
}: {
  state?: RecordingSpeakers['speakers']['state'];
  serverId?: string | null;
  audioUri?: string | null;
  failGet?: boolean;
  getFailure?: ApiFailure;
  session?: SessionStore;
  live?: ReturnType<typeof createFakeLiveConnection>;
} = {}) {
  const repo: RecordingsRepo = createFakeRecordingsRepo();
  const pipeline = createFakePipeline();
  const fake = createFakeSpeakersApi();
  const done = await fake.get('server-1');
  const speakers: SpeakersApi = {
    ...fake,
    get: async () => {
      if (failGet) throw new ApiFailure('offline');
      if (getFailure) throw getFailure;
      return viewIn(state, done);
    },
  };
  await repo.add({ ...base, audioUri });
  await repo.appendSegments('rec-1', [{ startMs: 0, endMs: 4000, text: 'Hello there' }]);
  if (serverId) await repo.update('rec-1', { serverId });
  await render(
    <ServicesProvider
      overrides={withSessionAuth(session, {
        repo,
        pipeline,
        speakers,
        ...(live ? { live: () => live } : {}),
      })}
    >
      <RecordingScreen />
    </ServicesProvider>,
  );
  await screen.findByText(base.title);
  return { repo, pipeline, fake };
}

describe('recording screen with speakers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    for (const key of Object.keys(mockProps)) delete mockProps[key as keyof typeof mockProps];
  });

  it('Screen_WhenNoServerId_ShouldShowTheV1Screen', async () => {
    await setup({ serverId: null });

    expect(await screen.findByText('Hello there')).toBeOnTheScreen();
    expect(mockProps.transcript).toBeUndefined();
    expect(mockProps.line).toBeUndefined();
  });

  it('Screen_WhenStateIsNone_ShouldShowTheV1Screen', async () => {
    await setup({ state: 'none' });

    expect(await screen.findByText('Hello there')).toBeOnTheScreen();
    expect(mockProps.transcript).toBeUndefined();
  });

  it('Screen_WhenOffline_ShouldShowTheV1ScreenWithNoError', async () => {
    await setup({ failGet: true });

    expect(await screen.findByText('Hello there')).toBeOnTheScreen();
    expect(mockProps.transcript).toBeUndefined();
  });

  it('Screen_WhenSpeakersDone_ShouldMountSpeakersTranscriptWithViewAndPlayhead', async () => {
    await setup();
    await waitFor(() => expect(mockProps.transcript).toBeDefined());

    expect(screen.queryByText('Hello there')).toBeNull();
    expect(mockProps.transcript?.view.speakers.rows).toHaveLength(4);
    expect(mockProps.transcript?.playheadMs).toBe(0);
    expect(mockProps.transcript?.playingIndex).toBe(0);
  });

  it('Screen_OnSeek_ShouldMoveThePlayer', async () => {
    await setup();
    await waitFor(() => expect(mockProps.transcript).toBeDefined());

    await act(async () => mockProps.transcript?.onSeek(42_000));

    expect(jest.mocked(useAudioPlayer).mock.results[0]?.value.seekTo).toHaveBeenCalledWith(42);
  });

  it.each(['queued', 'running', 'failed'] as const)(
    'Screen_WhenQueuedRunningOrFailed_ShouldMountIdentifyingLineAboveTheV1List (%s)',
    async (state) => {
      await setup({ state });
      await waitFor(() => expect(mockProps.line).toEqual({ state }));

      expect(await screen.findByText('Hello there')).toBeOnTheScreen();
      expect(mockProps.transcript).toBeUndefined();
    },
  );

  it('Screen_OnName_ShouldOpenTheSheetForThatSpeaker', async () => {
    const session = signedInTestStore();
    const live = createFakeLiveConnection();
    await setup({ session, live });
    await waitFor(() => expect(mockProps.transcript).toBeDefined());
    expect(mockProps.sheet?.speaker).toBeNull();

    await act(async () => mockProps.transcript?.onName('speaker-3'));

    expect(mockProps.sheet?.speaker?.id).toBe('speaker-3');
    expect(mockProps.sheet?.audio).toEqual({
      localUri: 'file:///a.m4a',
      remoteUrl: 'https://scribeworks.example/api/app/recordings/server-1/audio',
      headers: {},
    });
    await expect(mockProps.sheet?.prepareRemotePlay?.()).resolves.toEqual({
      Authorization: 'Bearer swd_secret',
    });
    await expect(mockProps.sheet?.names('le')).resolves.toEqual([
      { name: 'Lena Fischer', usedLabel: '2 recordings' },
    ]);
  });

  it('Screen_prepareRemotePlay_WhenSignedOut_ShouldReturnNull', async () => {
    await setup();
    await waitFor(() => expect(mockProps.transcript).toBeDefined());
    await act(async () => mockProps.transcript?.onName('speaker-3'));
    await expect(mockProps.sheet?.prepareRemotePlay?.()).resolves.toBeNull();
  });

  it('Screen_OnSave_ShouldRenameAndClose', async () => {
    await setup();
    await waitFor(() => expect(mockProps.transcript).toBeDefined());
    await act(async () => mockProps.transcript?.onName('speaker-3'));

    await act(async () => mockProps.sheet?.onSave('Ines'));

    expect(mockProps.sheet?.speaker).toBeNull();
    expect(mockProps.transcript?.view.speakers.rows.find((r) => r.id === 'speaker-3')?.name).toBe(
      'Ines',
    );
  });

  it('Screen_OnSaveFailing_ShouldKeepTheSheetOpenAndRethrow', async () => {
    const { fake } = await setup();
    await waitFor(() => expect(mockProps.transcript).toBeDefined());
    await act(async () => mockProps.transcript?.onName('speaker-3'));
    const failure = new ApiFailure('server', 409, 'speakers_busy');
    fake.failWith('name', failure);

    await expect(act(async () => mockProps.sheet?.onSave('Ines'))).rejects.toBe(failure);

    expect(mockProps.sheet?.speaker?.id).toBe('speaker-3');
  });

  it('Screen_OnClose_ShouldCloseTheSheet', async () => {
    await setup();
    await waitFor(() => expect(mockProps.transcript).toBeDefined());
    await act(async () => mockProps.transcript?.onName('speaker-3'));

    await act(async () => mockProps.sheet?.onClose());

    expect(mockProps.sheet?.speaker).toBeNull();
  });

  it('Screen_WhenNeedsAudio_ShouldMountTheNoticeWithHasLocalAudio', async () => {
    await setup({ state: 'needs_audio' });
    await waitFor(() => expect(mockProps.notice).toBeDefined());

    expect(mockProps.notice).toMatchObject({ hasLocalAudio: true, uploading: false });
    expect(await screen.findByText('Hello there')).toBeOnTheScreen();
  });

  it('Screen_WhenNeedsAudioAndNoLocalAudio_ShouldSayThereIsNone', async () => {
    await setup({ state: 'needs_audio', audioUri: null });
    await waitFor(() => expect(mockProps.notice).toBeDefined());

    expect(mockProps.notice?.hasLocalAudio).toBe(false);
  });

  it('Screen_OnUploadOnce_ShouldMarkTheRowKickAndShowUploadingUntilSent', async () => {
    const { repo, pipeline } = await setup({ state: 'needs_audio' });
    await waitFor(() => expect(mockProps.notice).toBeDefined());

    await act(async () => mockProps.notice?.onUploadOnce());

    await waitFor(() => expect(mockProps.notice?.uploading).toBe(true));
    expect((await repo.get('rec-1'))?.uploadAudioOnce).toBe(true);
    expect(pipeline.kicks).toBe(1);

    await act(async () => {
      await repo.update('rec-1', { audioUploaded: true, uploadAudioOnce: false });
    });
    await waitFor(() => expect(mockProps.notice?.uploading).toBe(false));
  });

  it('Screen_WhenTheUploadFailed_ShouldSayThatInWordsAndOfferTheUploadAgain', async () => {
    const { repo } = await setup({ state: 'needs_audio' });
    await act(async () => {
      await repo.update('rec-1', {
        uploadAudioOnce: true,
        error: { stage: 'upload', message: 'Request failed: client' },
      });
    });

    expect(await screen.findByTestId('audio-upload-failed')).toHaveTextContent(
      /The audio didn't upload\./,
    );
    await waitFor(() => expect(mockProps.notice?.uploading).toBe(false));
  });

  it('Screen_WhenTheServerRefusesTheRead_ShouldSaySoInWords', async () => {
    await setup({ getFailure: new ApiFailure('server', 500) });

    expect(await screen.findByTestId('speakers-failure')).toHaveTextContent(
      "Speakers couldn't be loaded from your server.",
    );
  });

  it('Screen_WhenThePhoneIsNotApprovedYet_ShouldSaySpeakersWaitForApproval', async () => {
    await setup({ getFailure: new ApiFailure('pending') });

    expect(await screen.findByTestId('speakers-failure')).toHaveTextContent(/admin approves/);
  });
});
