import { createElement, lazy, Suspense } from 'react';
import { scenario } from '../lazy';
import type { Services } from '../../../src/services/Services';
import type { Scenario } from '../../scenario';

export const names = ['sx-again', 'sx-again-download-first'] as const;

type Seeds = typeof import('../../seeds');

// Heard in English and Thai, audio on the server, and a person who has server transcription on: Transcribe again offers Where.
const onTheServer = (s: Seeds) => async (): Promise<Partial<Services>> => {
  const [fake, store, settings] = await Promise.all([
    import('../../../src/core/transcription/fakeTranscriptionApi'),
    import('../../../src/core/transcription/TranscriptionOptionsStore'),
    import('../../../src/core/transcription/fakeServerTranscriptionSettings'),
  ]);
  const base = await s.seedMixedRecording();
  await base.repo!.update('r1', { audioUploaded: true });
  const signedIn = await s.seedSignedIn();
  const transcriptionApi = fake.createFakeTranscriptionApi(fake.fakeOptions);
  const transcriptionOptions = store.createTranscriptionOptionsStore(
    transcriptionApi,
    signedIn.session!,
  );
  await transcriptionOptions.refresh();
  return {
    ...signedIn,
    ...base,
    transcriptionApi,
    transcriptionOptions,
    serverTranscriptionSettings: settings.createFakeServerTranscriptionSettings({ on: true }),
  };
};

// The dialog is a component of its own file, loaded when the scenario runs: this file is read in plain Node.
const Download = lazy(() => import('./againDownloadScenario'));
const DownloadScreen = () => createElement(Suspense, { fallback: null }, createElement(Download));

// P9: Transcribe again with the server as a choice. S4: Transcribe on this phone with no model downloaded.
export const scenarios: Record<(typeof names)[number], Scenario> = {
  'sx-again': scenario({
    screen: (s) => s.recordingAt1048,
    nav: { title: 'Supplier call, Bangkok', back: true },
    seed: onTheServer,
    sheet: {
      open: async (page) => {
        await page.getByRole('button', { name: 'More', exact: true }).click();
        await page.getByText('Transcribe again', { exact: true }).click();
      },
      ready: 'On your server',
    },
  }),
  'sx-again-download-first': {
    Screen: DownloadScreen,
    nav: { title: 'Supplier call, Bangkok', back: true },
    seed: async () => (await import('../../seeds')).seedMixedRecording(),
    sheet: { ready: 'Download Whisper small first?' },
  },
};
