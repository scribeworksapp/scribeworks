import { fireEvent, render, screen } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import { createFakePipeline } from '../../core/pipeline/fakePipeline';
import { createFakeRecordingsRepo } from '../../core/recordings/fakeRecordingsRepo';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { withSessionAuth } from '../../testing/withSessionAuth';
import { createFakeSpeakersApi } from '../../core/speakers/fakeSpeakersApi';
import type { RecordingSpeakers, SpeakersApi } from '../../core/speakers/SpeakersApi';
import { ServicesProvider } from '../../services/ServicesProvider';
import { RecordingScreen } from './RecordingScreen';

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn() }),
  useLocalSearchParams: () => ({ id: 'rec-1' }),
  useIsFocused: () => true,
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
      <ServicesProvider
        overrides={withSessionAuth(createFakeSessionStore(), {
          repo,
          pipeline: createFakePipeline(),
          speakers,
        })}
      >
        <RecordingScreen />
      </ServicesProvider>,
    );

    await fireEvent.press(await screen.findByTestId(`speaker-name-${unnamed.id}`));

    expect(await screen.findByText(`Who is ${unnamed.label}?`)).toBeOnTheScreen();
  });
});
