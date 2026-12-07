// The progress scenarios' screens and seeds. progress.ts loads this lazily: screens.spec.ts imports the slot's names in
// plain Node, where react-native and the app's modules cannot load.
// Compare with design/scr-861-on-device-speakers/png/p1-*, p2-* and p8-* (light and dark).
import { createElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Services } from '../../src/services/Services';
import { createLockCardPresenter } from '../../src/lockedSync/presenter';
import { createMemoryRepo } from '../../src/core/recordings/memoryRepo';
import type { NewRecording } from '../../src/core/recordings/RecordingsRepo';
import type { PhoneSpeakers, PipelineStage } from '../../src/core/recordings/types';
import { RecordingScreen } from '../../src/screens/recording/RecordingScreen';
import { RecordingsScreen } from '../../src/screens/home/RecordingsScreen';
import { fonts, useTheme } from '../../src/theme';
import { harness } from '../harnessState';

const day = '2026-12-07';
const now = () => new Date(`${day}T10:36:00+07:00`);

const row = (
  title: string,
  sourceKind: NewRecording['sourceKind'],
  sourceName: string,
  recordedAt: string,
  durationMs: number,
  externalId: string,
): NewRecording => ({
  title,
  sourceKind,
  sourceName,
  recordedAt,
  durationMs,
  externalId,
  audioUri: 'file:///harness/a.m4a',
  mimeType: 'audio/mp4',
});

const speakers = (state: PhoneSpeakers['state'], count = 0): PhoneSpeakers => ({
  state,
  tries: 1,
  engine: 'phone:pyannote-segmentation-3.0',
  expected: null,
  count,
  names: {},
  where: state === 'done' ? 'phone' : null,
});

function newRepo() {
  let n = 0;
  return createMemoryRepo({ now: () => `${day}T10:36:00+07:00`, newId: () => `rec-${++n}` });
}

export async function seedList(): Promise<Partial<Services>> {
  const repo = newRepo();
  const put = async (
    input: NewRecording,
    stage: PipelineStage,
    extra: { progress?: number; speakers?: PhoneSpeakers } = {},
  ) => {
    const { recording } = await repo.add(input);
    await repo.update(recording.id, { stage, ...extra });
  };
  await put(
    row('Weekly planning', 'plaud', 'Plaud NOTE', `${day}T10:00:00+07:00`, 1915000, 'a'),
    'diarizing',
    {
      progress: 0.4,
      speakers: speakers('running'),
    },
  );
  await put(
    row('Design review', 'mic', 'Phone mic', `${day}T09:15:00+07:00`, 2538000, 'b'),
    'queued',
  );
  await put(
    row('1:1 with Sam', 'mic', 'Phone mic', '2026-12-06T16:00:00+07:00', 1800000, 'c'),
    'transcribed',
  );
  await put(
    row(
      'Guest lecture: event sourcing',
      'plaud',
      'Plaud NOTE',
      '2026-12-07T08:00:00+07:00',
      3600000,
      'd',
    ),
    'uploaded',
  );
  return { repo };
}

export async function seedProcessing(): Promise<Partial<Services>> {
  const repo = newRepo();
  const { recording } = await repo.add(
    row('Weekly planning', 'plaud', 'Plaud NOTE', `${day}T10:00:00+07:00`, 1915000, 'a'),
  );
  await repo.update(recording.id, {
    stage: 'transcribing',
    progress: 0.63,
    engine: 'whisper-small',
    speakers: speakers('done', 4),
  });
  harness.params = { id: recording.id };
  harness.player = { playing: false, currentTime: 0 };
  return { repo };
}

// The lock card is native: the harness draws what the presenter hands the native side, in the card's frame.
export function LockCardPreview() {
  const { colors } = useTheme();
  const result = createLockCardPresenter().present(
    [
      {
        id: 'r1',
        sourceKind: 'plaud',
        sourceName: 'Plaud NOTE',
        externalId: 'a',
        title: 'Weekly planning',
        recordedAt: `${day}T10:00:00+07:00`,
        durationMs: 1915000,
        audioUri: 'file:///harness/a.m4a',
        mimeType: 'audio/mp4',
        stage: 'diarizing',
        progress: 0.4,
        audioUploaded: false,
        createdAt: `${day}T10:00:00+07:00`,
        sendToWebhooks: true,
        speakers: speakers('running'),
      },
    ],
    {
      platform: 'android',
      useMobileData: false,
      serverHost: null,
      signedIn: true,
      hot: false,
      battery: 0.8,
      charging: false,
      budgetUsed: false,
      mobileDataOnce: new Set(),
    },
  );
  const card = result.card;
  if (!card) return null;
  return createElement(
    View,
    { style: [styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }] },
    createElement(Text, { style: [styles.title, { color: colors.ink }] }, card.title),
    createElement(Text, { style: [styles.text, { color: colors.inkMuted }] }, card.text),
    card.progress !== null
      ? createElement(
          View,
          { style: [styles.track, { backgroundColor: colors.edge }] },
          createElement(View, {
            style: [
              styles.fill,
              { backgroundColor: colors.info, width: `${Math.round(card.progress * 100)}%` },
            ],
          }),
        )
      : null,
  );
}

const styles = StyleSheet.create({
  card: { margin: 16, padding: 16, borderRadius: 16, borderWidth: 1, gap: 8 },
  title: { fontFamily: fonts.bold, fontSize: 18 },
  text: { fontFamily: fonts.regular, fontSize: 16 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6 },
});

export const ListScreen = () => createElement(RecordingsScreen, { now });
export const ProcessingScreen = () => createElement(RecordingScreen, { now });
