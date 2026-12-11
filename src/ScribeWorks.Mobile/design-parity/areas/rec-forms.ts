// screens.spec.ts imports the area files in plain Node, so the name-a-speaker component loads lazily, in its own file.
import { createElement, lazy, Suspense } from 'react';
import type { Scenario } from '../scenario';
import { scenarios as recParity } from './rec-parity';

export const names = ['s3-write-as', 's3-name-speaker'] as const;

const NameSpeaker = lazy(() => import('./recFormsNameSpeaker'));

// S3 (design/scr-1133-phone-density): the form sheets. No baselines are committed by this task; REC-parity takes them.
export const scenarios: Record<(typeof names)[number], Scenario> = {
  // The Write as sheet with the word typed, as P13 shows it.
  's3-write-as': { ...recParity['p13-write-as'] },
  's3-name-speaker': {
    Screen: () => createElement(Suspense, { fallback: null }, createElement(NameSpeaker)),
    after: async () => {
      await import('./recFormsNameSpeaker');
      await new Promise((resolve) => setTimeout(resolve, 300));
    },
    sheet: { ready: 'Who is Speaker 3?' },
  },
};
