import { scenario } from '../lazy';
import type { Scenario } from '../../scenario';
import type { Services } from '../../../src/services/Services';
import type { ServerTranscriptionSettingsValue } from '../../../src/core/transcription/ServerTranscriptionSettings';
import type { TranscriptionOptions } from '../../../src/core/transcription/TranscriptionApi';

export const names = ['sx-leaves', 'sx-leaves-server'] as const;

type Seeds = typeof import('../../seeds');

// A signed-in person whose server answers with `pick`'s options and whose own setting is `setting`. The app's modules
// load here, not at the top of the file: the spec reads this file in plain Node.
const offering =
  (
    pick: (
      fake: typeof import('../../../src/core/transcription/fakeTranscriptionApi'),
    ) => TranscriptionOptions,
    setting: Partial<ServerTranscriptionSettingsValue>,
  ) =>
  (s: Seeds) =>
  async (): Promise<Partial<Services>> => {
    const [fake, store, settings] = await Promise.all([
      import('../../../src/core/transcription/fakeTranscriptionApi'),
      import('../../../src/core/transcription/TranscriptionOptionsStore'),
      import('../../../src/core/transcription/fakeServerTranscriptionSettings'),
    ]);
    const base = await s.seedSignedIn();
    const transcriptionApi = fake.createFakeTranscriptionApi(pick(fake));
    const transcriptionOptions = store.createTranscriptionOptionsStore(
      transcriptionApi,
      base.session!,
    );
    await transcriptionOptions.refresh();
    return {
      ...base,
      transcriptionApi,
      transcriptionOptions,
      serverTranscriptionSettings: settings.createFakeServerTranscriptionSettings(setting),
    };
  };

// The person has agreed to a hosted provider and picked its model.
const cloudRef = 'cloud/6f1d3c52a8e44b0f9a7d2b6c1e5f4a30/openai/gpt-transcribe';
const cloudPicked = (
  fake: typeof import('../../../src/core/transcription/fakeTranscriptionApi'),
) => {
  const [local, hosted] = fake.fakeOptions.models;
  return {
    ...fake.fakeOptions,
    models: [
      local,
      {
        ...hosted,
        ref: cloudRef,
        name: 'GPT transcribe',
        providerName: 'OpenAI',
        providerHost: 'api.openai.com',
        needsConsent: false,
        passesOn: false,
      },
    ],
  };
};

const processing = {
  screen: (s: Seeds) => s.GroupScreen,
  params: { group: 'processing' },
  nav: { title: 'Processing & upload', back: true },
  // The harness stub has no portal, so the shot is the whole page once the sheet shows.
  sheet: {
    open: async (page: import('@playwright/test').Page) => {
      await page.getByText('What leaves this phone', { exact: true }).click();
      await page.getByText('To your server', { exact: true }).waitFor();
      await page.evaluate(() => {
        for (const el of document.querySelectorAll<HTMLElement>('*')) {
          if (getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0.4)') {
            el.style.position = 'fixed';
            el.style.zIndex = '100';
          }
        }
      });
    },
    ready: 'To your server',
  },
} as const;

// P10: Processing & upload with its What leaves this phone sheet, while the server transcribes.
export const scenarios: Record<(typeof names)[number], Scenario> = {
  // A hosted model is picked: the sheet names the provider.
  'sx-leaves': scenario({
    ...processing,
    seed: offering(cloudPicked, { on: true, model: cloudRef }),
  }),
  // A model on the server: no provider line.
  'sx-leaves-server': scenario({ ...processing, seed: (s) => s.seedServerTranscriptionOn }),
};
