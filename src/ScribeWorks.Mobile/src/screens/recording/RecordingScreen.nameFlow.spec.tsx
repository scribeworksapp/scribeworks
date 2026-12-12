import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import { createFakePipeline } from '../../core/pipeline/fakePipeline';
import { createFakeRecordingsRepo } from '../../core/recordings/fakeRecordingsRepo';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { withSessionAuth } from '../../testing/withSessionAuth';
import { createFakeSpeakersApi } from '../../core/speakers/fakeSpeakersApi';
import type { RecordingSpeakers, SpeakersApi } from '../../core/speakers/SpeakersApi';
import { ApiFailure } from '../../core/upload/RecordingsApi';
import { createFakeLiveConnection } from '@scribeworks/core/testing';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../theme/Toast';
import { setupWithSpeakers } from '../../test-support/recordingPage';
import { signedInTestStore } from '../../testing/signedInTestSession';
import { RecordingScreen } from './RecordingScreen';
import type { IdentifyingLineProps } from './speakers/IdentifyingLine';
import type { NameSpeakerSheetProps } from './speakers/NameSpeakerSheet';
import type { NoSpeakersNoticeProps } from './speakers/NoSpeakersNotice';
import type { SpeakersTranscriptProps } from './speakers/SpeakersTranscript';

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn() }),
  useLocalSearchParams: () => ({ id: 'rec-1' }),
  useIsFocused: () => true,
  Stack: jest.requireActual('../../test-support/expoRouterStack').Stack,
}));

// What each part was last given, so a spec can call its callbacks. The real part still draws.
const mockProps: {
  transcript?: SpeakersTranscriptProps;
  line?: IdentifyingLineProps;
  sheet?: NameSpeakerSheetProps;
  notice?: NoSpeakersNoticeProps;
} = {};

jest.mock('./speakers/SpeakersTranscript', () => ({
  SpeakersTranscript: (props: SpeakersTranscriptProps) => {
    mockProps.transcript = props;
    const { SpeakersTranscript: Actual } = jest.requireActual('./speakers/SpeakersTranscript');
    return <Actual {...props} />;
  },
}));
jest.mock('./speakers/IdentifyingLine', () => ({
  IdentifyingLine: (props: IdentifyingLineProps) => {
    mockProps.line = props;
    const { IdentifyingLine: Actual } = jest.requireActual('./speakers/IdentifyingLine');
    return <Actual {...props} />;
  },
}));
jest.mock('./speakers/NameSpeakerSheet', () => ({
  NameSpeakerSheet: (props: NameSpeakerSheetProps) => {
    mockProps.sheet = props;
    const { NameSpeakerSheet: Actual } = jest.requireActual('./speakers/NameSpeakerSheet');
    return <Actual {...props} />;
  },
}));
jest.mock('./speakers/NoSpeakersNotice', () => ({
  NoSpeakersNotice: (props: NoSpeakersNoticeProps) => {
    mockProps.notice = props;
    const { NoSpeakersNotice: Actual } = jest.requireActual('./speakers/NoSpeakersNotice');
    return <Actual {...props} />;
  },
}));

// The real screen, transcript and naming sheet, on the golden done view (Speaker 4 has no name).
const golden = JSON.parse(
  readFileSync(
    new URL('../../../../contracts/speakers/recording-page-speakers.json', import.meta.url),
    'utf8',
  ),
) as RecordingSpeakers;

describe('recording screen naming flow', () => {
  it('Screen_PressingAnUnnamedSpeakersHeader_ShouldOpenTheNamingSheet', async () => {
    const repo = createFakeRecordingsRepo();
    await repo.add({
      sourceKind: 'plaud',
      sourceName: 'Recorder',
      externalId: 'x',
      title: 'Weekly planning',
      recordedAt: '2026-12-05T07:15:00+07:00',
      durationMs: 1_915_000,
      audioUri: 'file:///a.m4a',
      mimeType: 'audio/mp4',
    });
    await repo.update('rec-1', { serverId: 'server-1' });
    const speakers: SpeakersApi = {
      ...createFakeSpeakersApi(),
      get: async () => golden,
    };
    const unnamed = golden.speakers.rows.find((r) => r.name === null);
    if (!unnamed) throw new Error('the golden has no unnamed speaker');
    await render(
      <ToastProvider>
        <ServicesProvider
          overrides={withSessionAuth(createFakeSessionStore(), {
            repo,
            pipeline: createFakePipeline(),
            speakers,
          })}
        >
          <RecordingScreen />
        </ServicesProvider>
      </ToastProvider>,
    );

    await fireEvent.press(await screen.findByTestId(`speaker-name-${unnamed.id}`));

    expect(await screen.findByText(`Who is ${unnamed.label}?`)).toBeOnTheScreen();
  });
});

describe('recording screen with speakers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    for (const key of Object.keys(mockProps)) delete mockProps[key as keyof typeof mockProps];
  });

  it('Screen_OnName_ShouldOpenTheSheetForThatSpeaker', async () => {
    const session = signedInTestStore();
    const live = createFakeLiveConnection();
    await setupWithSpeakers({ session, live });
    await waitFor(() => expect(mockProps.transcript).toBeDefined());
    expect(mockProps.sheet?.speaker).toBeNull();

    await act(async () => mockProps.transcript?.onName('speaker-3'));

    expect(mockProps.sheet?.speaker?.id).toBe('speaker-3');
    expect(mockProps.sheet?.audio).toEqual({
      localUri: 'file:///a.m4a',
      remoteUrl: 'https://scribeworks.example/api/app/recordings/server-1/audio',
    });
    await expect(mockProps.sheet?.prepareRemotePlay?.()).resolves.toEqual({
      Authorization: 'Bearer swd_secret',
    });
    await expect(mockProps.sheet?.names('le')).resolves.toEqual([
      { name: 'Lena Fischer', usedLabel: '2 recordings' },
    ]);
  });

  it('Screen_prepareRemotePlay_WhenSignedOut_ShouldReturnNull', async () => {
    await setupWithSpeakers();
    await waitFor(() => expect(mockProps.transcript).toBeDefined());
    await act(async () => mockProps.transcript?.onName('speaker-3'));
    await expect(mockProps.sheet?.prepareRemotePlay?.()).resolves.toBeNull();
  });

  it('Screen_OnSave_ShouldRenameAndClose', async () => {
    await setupWithSpeakers();
    await waitFor(() => expect(mockProps.transcript).toBeDefined());
    await act(async () => mockProps.transcript?.onName('speaker-3'));

    await act(async () => mockProps.sheet?.onSave('Ines'));

    expect(mockProps.sheet?.speaker).toBeNull();
    expect(mockProps.transcript?.view.speakers.rows.find((r) => r.id === 'speaker-3')?.name).toBe(
      'Ines',
    );
  });

  it('Screen_OnSaveFailing_ShouldKeepTheSheetOpenAndRethrow', async () => {
    const { fake } = await setupWithSpeakers();
    await waitFor(() => expect(mockProps.transcript).toBeDefined());
    await act(async () => mockProps.transcript?.onName('speaker-3'));
    const failure = new ApiFailure('server', 409, 'speakers_busy');
    fake.failWith('name', failure);

    await expect(act(async () => mockProps.sheet?.onSave('Ines'))).rejects.toBe(failure);

    expect(mockProps.sheet?.speaker?.id).toBe('speaker-3');
  });

  it('Screen_OnClose_ShouldCloseTheSheet', async () => {
    await setupWithSpeakers();
    await waitFor(() => expect(mockProps.transcript).toBeDefined());
    await act(async () => mockProps.transcript?.onName('speaker-3'));

    await act(async () => mockProps.sheet?.onClose());

    expect(mockProps.sheet?.speaker).toBeNull();
  });
});
