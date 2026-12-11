import * as Device from 'expo-device';
import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import type { SpeakerRerun } from '../core/speakers/SpeakerRerun';
import type { SpeakersApi } from '../core/speakers/SpeakersApi';
import type { SpeakerWindowStore } from '../core/speakers/SpeakerWindowStore';
import type { VoicePrintStore } from '../core/voice/VoicePrintStore';
import type { RecordingsApi } from '../core/upload/RecordingsApi';
import { createSpeakerRerun as createRerun } from '../speakers/speakerRerun';

export function createSpeakerRerun(
  repo: RecordingsRepo,
  windows: SpeakerWindowStore,
  api: RecordingsApi,
  speakers: SpeakersApi,
  voicePrints: VoicePrintStore,
): SpeakerRerun {
  return createRerun({
    repo,
    windows,
    api,
    speakers,
    voicePrints,
    phoneName: Device.modelName ?? Device.deviceName ?? 'Phone',
  });
}
