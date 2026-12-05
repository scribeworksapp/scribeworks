import { transcribeAccepts, uploadAccepts, type Stage } from './Pipeline';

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
