import { diarizeAccepts, skip } from '../speakers/speakerState';
import { transcribeAccepts, uploadAccepts, type Stage } from './Pipeline';

// Settle a row's speakers as skipped, so transcription can start.
export function createFakeDiarizeStage(): Stage {
  return {
    name: 'diarize',
    accepts: diarizeAccepts,
    run: async (rec, { repo }) => {
      if (rec.speakers) await repo.update(rec.id, { speakers: skip(rec.speakers, 'unavailable') });
    },
  };
}

// Pass a row straight through to the next state.
export function createFakeTranscribeStage(): Stage {
  return {
    name: 'transcribe',
    accepts: (rec) => transcribeAccepts.includes(rec.stage),
    run: async (rec, { repo }) => {
      await repo.update(rec.id, { stage: 'transcribed', progress: 1 });
    },
  };
}

export function createFakeUploadStage(): Stage {
  return {
    name: 'upload',
    accepts: (rec) => uploadAccepts.includes(rec.stage),
    run: async (rec, { repo }) => {
      await repo.update(rec.id, { stage: 'uploaded', progress: 1 });
    },
  };
}
