import type { Pipeline } from './Pipeline';

export interface FakePipeline extends Pipeline {
  kicks: number;
  resumes: number;
}

export function createFakePipeline(): FakePipeline {
  const fake: FakePipeline = {
    kicks: 0,
    resumes: 0,
    kick: () => {
      fake.kicks++;
    },
    resume: async () => {
      fake.resumes++;
    },
  };
  return fake;
}
