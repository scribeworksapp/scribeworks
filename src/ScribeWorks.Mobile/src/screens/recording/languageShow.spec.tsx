import { render, screen, within } from '@testing-library/react-native';
import { createFakePipeline } from '../../core/pipeline/fakePipeline';
import { createFakeRecordingsRepo } from '../../core/recordings/fakeRecordingsRepo';
import type { RecordingsRepo } from '../../core/recordings/RecordingsRepo';
import { createFakeSpeakersApi } from '../../core/speakers/fakeSpeakersApi';
import { ApiFailure } from '../../core/upload/RecordingsApi';
import { createFakeRecordingsApi } from '../../core/upload/fakeUpload';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { ServicesProvider } from '../../services/ServicesProvider';
import { withSessionAuth } from '../../testing/withSessionAuth';
import {
  cleanupGolden,
  fixedNow,
  recordingBase,
  setupRecording,
} from '../../test-support/recordingPage';
import { ToastProvider } from '../../theme/Toast';
import { RecordingScreen } from './RecordingScreen';

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn() }),
  useLocalSearchParams: () => ({ id: 'rec-1' }),
  useIsFocused: () => true,
  Stack: jest.requireActual('../../test-support/expoRouterStack').Stack,
}));

const thai = 'สวัสดีครับ'.repeat(2);
const mixedLines = [
  { startMs: 0, endMs: 4000, text: 'Hello there', language: 'en' },
  { startMs: 4000, endMs: 9000, text: 'Second line is here', language: 'en' },
  { startMs: 9000, endMs: 13000, text: thai, language: 'th' },
  { startMs: 13000, endMs: 17000, text: thai + '.', language: 'th' },
  { startMs: 17000, endMs: 22000, text: 'And back to English now for a while', language: 'en' },
];
const spans = [
  { fromMs: 0, codes: ['en'] },
  { fromMs: 9000, codes: ['en', 'th'] },
];

const withLines =
  (lines: object[], languages?: object[], language = 'en') =>
  async (repo: RecordingsRepo) => {
    await repo.clearSegments('rec-1');
    await repo.appendSegments('rec-1', lines as never);
    await repo.update('rec-1', {
      language,
      ...(languages ? { languages: languages as never } : {}),
    });
  };

describe('language tags and header', () => {
  it('a mixed recording: tags the Thai lines only, and the header names both', async () => {
    await setupRecording({}, undefined, withLines(mixedLines, spans));
    expect(await screen.findAllByText('TH')).toHaveLength(2);
    expect(within(screen.getByTestId('segment-2')).getByLabelText('Thai')).toBeOnTheScreen();
    expect(within(screen.getByTestId('segment-0')).queryByText('TH')).toBeNull();
    expect(screen.queryByText('EN')).toBeNull();
    expect(screen.getByTestId('segment-2').props.accessibilityLabel).toMatch(/, Thai$/);
    expect(screen.getByTestId('segment-0').props.accessibilityLabel).toBeUndefined();
    expect(screen.getByTestId('recording-meta-languages')).toHaveTextContent('· English, Thai');
  });

  it('a Thai-only recording: no tags', async () => {
    const lines = mixedLines.map((l) => ({ ...l, language: 'th' }));
    await setupRecording({}, undefined, withLines(lines, [{ fromMs: 0, codes: ['th'] }], 'th'));
    expect(screen.queryByText('TH')).toBeNull();
    expect(screen.getByTestId('recording-meta-languages')).toHaveTextContent('· Thai');
  });

  it('a recording whose lines carry no language: no tags and nothing in the header', async () => {
    const lines = mixedLines.map((l) => ({ startMs: l.startMs, endMs: l.endMs, text: l.text }));
    await setupRecording({}, undefined, withLines(lines, [{ fromMs: 0, codes: ['en'] }]));
    expect(screen.queryByText('TH')).toBeNull();
    expect(screen.queryByTestId('recording-meta-languages')).toBeNull();
  });

  it('an old recording looks as it does today', async () => {
    await setupRecording();
    expect(screen.queryByTestId('recording-meta-languages')).toBeNull();
    expect(screen.queryByLabelText('Thai')).toBeNull();
  });
});

describe('language tags on the clean version', () => {
  it('tags the clean line from the raw line at the same index', async () => {
    const repo: RecordingsRepo = createFakeRecordingsRepo();
    const api = createFakeRecordingsApi();
    await repo.add(recordingBase);
    await repo.update('rec-1', { serverId: 'srv-1', language: 'en' });
    await repo.appendSegments('rec-1', [
      { startMs: 0, endMs: 4000, text: 'Hello there is a long line', language: 'en' },
      { startMs: 4000, endMs: 9000, text: thai, language: 'th' },
    ]);
    const view = cleanupGolden('cleanup-ready');
    api.cleanups.set('srv-1', {
      ...view,
      openIn: 'clean',
      segments: [
        { ...view.segments![0], index: 0, text: 'Hello there is a long line.' },
        { ...view.segments![0], index: 1, startMs: 4000, text: thai + '.', fixes: [] },
      ],
    });
    const speakers = createFakeSpeakersApi();
    speakers.failWith('get', new ApiFailure('offline'));
    await render(
      <ToastProvider>
        <ServicesProvider
          overrides={withSessionAuth(createFakeSessionStore(), {
            repo,
            api,
            pipeline: createFakePipeline(),
            speakers,
          })}
        >
          <RecordingScreen now={() => fixedNow} />
        </ServicesProvider>
      </ToastProvider>,
    );
    expect(await screen.findByText(new RegExp(`${thai}\\.`))).toBeOnTheScreen();
    expect(screen.getAllByText('TH')).toHaveLength(1);
    expect(within(screen.getByTestId('segment-1')).getByText('TH')).toBeOnTheScreen();
  });
});
