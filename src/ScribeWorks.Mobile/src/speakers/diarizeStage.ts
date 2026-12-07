import type { AudioDecoder } from '../core/audio/AudioDecoder';
import type { Stage } from '../core/pipeline/Pipeline';
import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import type { SpeakerEngine } from '../core/speakers/SpeakerEngine';
import type { SpeakerSettings } from '../core/speakers/SpeakerSettings';
import type { SpeakerWindowStore } from '../core/speakers/SpeakerWindowStore';
import { diarizeAccepts, skip } from '../core/speakers/speakerState';
import type { ModelStore } from '../core/transcribe/ModelStore';
import type { PowerPolicy } from '../core/transcribe/PowerPolicy';
import type { ThermalPolicy } from '../core/transcribe/ThermalPolicy';

export interface DiarizeStageDeps {
  repo: RecordingsRepo;
  decoder: AudioDecoder;
  engine: SpeakerEngine;
  windows: SpeakerWindowStore;
  speakerModels: ModelStore;
  speakerSettings: SpeakerSettings;
  power: PowerPolicy;
  thermal: ThermalPolicy;
  // Null when the phone does not say.
  deviceRamBytes: number | null;
}

// TODO: the windowed diarize stage replaces this; until then a row skips straight to transcription.
export function createDiarizeStage(deps: DiarizeStageDeps): Stage {
  void deps;
  return {
    name: 'diarize',
    accepts: diarizeAccepts,
    async run(rec, { repo }) {
      if (!rec.speakers) return;
      await repo.update(rec.id, { speakers: skip(rec.speakers, 'unavailable') });
    },
  };
}
