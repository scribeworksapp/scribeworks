import type { Pipeline } from './Pipeline';

export interface FakePipeline extends Pipeline {
  kicks: number;
  resumes: number;
  stops: number;
  idles: number;
  stop(): Promise<void>;
  idle(): Promise<void>;
}

export function createFakePipeline(): FakePipeline {
  const fake: FakePipeline = {
    kicks: 0,
    resumes: 0,
    stops: 0,
    idles: 0,
    kick: () => {
      fake.kicks++;
    },
    resume: async () => {
      fake.resumes++;
    },
    stop: async () => {
      fake.stops++;
    },
    idle: async () => {
      fake.idles++;
    },
  };
  return fake;
}
