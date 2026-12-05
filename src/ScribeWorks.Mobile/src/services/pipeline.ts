import type { Pipeline } from '../core/pipeline/Pipeline';
import { createFakePipeline } from '../core/pipeline/fakePipeline';

// TODO: replace with runPipeline over the real stages
export function createPipeline(): Pipeline {
  return createFakePipeline();
}
