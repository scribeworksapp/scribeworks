import type { Stage } from '../core/pipeline/Pipeline';
import { createFakeTranscribeStage } from '../core/pipeline/fakeStages';

// TODO: replace with the stage that decodes and transcribes on the phone
export function createTranscribeStage(): Stage {
  return createFakeTranscribeStage();
}
