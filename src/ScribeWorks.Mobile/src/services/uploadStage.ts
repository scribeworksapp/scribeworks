import type { Stage } from '../core/pipeline/Pipeline';
import { createFakeUploadStage } from '../core/pipeline/fakeStages';

// TODO: replace with the stage that uploads the transcript and audio
export function createUploadStage(): Stage {
  return createFakeUploadStage();
}
