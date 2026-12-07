import type { Stage } from '../core/pipeline/Pipeline';
import {
  createTranscribeStage as createStage,
  type TranscribeStageDeps,
} from '../transcribe/transcribeStage';

// The stage shares the app's decoder, model store, power policy and thermal policy, so it takes them from createServices.
export function createTranscribeStage(deps: TranscribeStageDeps): Stage {
  return createStage(deps);
}
