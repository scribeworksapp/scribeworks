import type { Page } from '@playwright/test';
import { createElement } from 'react';
import { scenario } from '../lazy';
import type { Scenario } from '../../scenario';
import type { Services } from '../../../src/services/Services';
import type {
  SpeechModelOption,
  TranscriptionOptions,
} from '../../../src/core/transcription/TranscriptionApi';

export const names = ['sx-picker', 'sx-picker-consent', 'sx-picker-openrouter'] as const;

const openAiId = '0b9f1a6e5c3d4e7f8a1b2c3d4e5f6a7b';
const openRouterId = '6f1d3c52a8e44b0f9a7d2b6c1e5f4a30';

const server = (
  id: string,
  name: string,
  detailLabel: string,
  languages: string[],
  isDefault = false,
): SpeechModelOption => ({
  ref: `local/${id}`,
  name,
  where: 'server',
  providerName: null,
  providerHost: null,
  detailLabel,
  languages,
  isDefault,
  needsConsent: false,
  policyUrl: null,
  passesOn: false,
});

const cloud = (
  providerId: string,
  providerName: string,
  host: string,
  policyUrl: string,
  id: string,
  name: string,
  detailLabel: string,
  languages: string[],
): SpeechModelOption => ({
  ref: `cloud/${providerId}/${id}`,
  name,
  where: 'cloud',
  providerName,
  providerHost: host,
  detailLabel,
  languages,
  isDefault: false,
  needsConsent: true,
  policyUrl,
  passesOn: providerId === openRouterId,
});

const offered: TranscriptionOptions = {
  shown: true,
  offLabel: null,
  serverHost: 'scribe.example.test',
  defaultRef: 'local/whisper-large-v3-turbo-int8',
  models: [
    server(
      'whisper-large-v3-turbo-int8',
      'Whisper large-v3-turbo',
      '1.0 GB · 99 languages',
      ['en', 'th', 'de'],
      true,
    ),
    server('cohere-transcribe', 'Cohere Transcribe', '2.7 GB · 14 languages', ['en', 'de']),
    server('parakeet-tdt-v3', 'Parakeet TDT 0.6B v3', '0.7 GB · 25 European languages', [
      'en',
      'de',
    ]),
    cloud(
      openAiId,
      'OpenAI',
      'api.openai.com',
      'https://example.test/openai-policy',
      'gpt-transcribe',
      'OpenAI gpt-transcribe',
      'About $0.27 an hour · many languages · through OpenAI',
      [],
    ),
    cloud(
      openRouterId,
      'OpenRouter',
      'openrouter.ai',
      'https://example.test/openrouter-policy',
      'cohere-transcribe-2',
      'Cohere Transcribe 2',
      'About $0.09 an hour · 14 languages · through OpenRouter',
      ['en', 'de'],
    ),
  ],
};

// The sheet's own module and the options it draws, kept from the seed to the screen: the app's modules load in the seed,
// never at the top of this file (the spec reads it in plain Node).
let loaded: {
  Sheet: typeof import('../../../src/screens/settings/sections/server/ServerModelSheet').ServerModelSheet;
  options: TranscriptionOptions;
} | null = null;

const seedPicker =
  (options: TranscriptionOptions) =>
  (s: typeof import('../../seeds')) =>
  async (): Promise<Partial<Services>> => {
    const [sheet, fake, store, settings] = await Promise.all([
      import('../../../src/screens/settings/sections/server/ServerModelSheet'),
      import('../../../src/core/transcription/fakeTranscriptionApi'),
      import('../../../src/core/transcription/TranscriptionOptionsStore'),
      import('../../../src/core/transcription/fakeServerTranscriptionSettings'),
    ]);
    const base = await s.seedSignedIn();
    const { models } = await s.seedLanguages(
      [
        { code: 'en', on: true },
        { code: 'th', on: true },
      ],
      'whisper-small',
    );
    const transcriptionApi = fake.createFakeTranscriptionApi(options);
    const transcriptionOptions = store.createTranscriptionOptionsStore(
      transcriptionApi,
      base.session!,
    );
    await transcriptionOptions.refresh();
    loaded = { Sheet: sheet.ServerModelSheet, options: transcriptionOptions.get()! };
    return {
      ...base,
      models,
      transcriptionApi,
      transcriptionOptions,
      serverTranscriptionSettings: settings.createFakeServerTranscriptionSettings({ on: true }),
    };
  };

// Only the sheet over the screen's header, so a change to the Settings rows behind it moves no shot.
function SheetOnly() {
  return createElement(loaded!.Sheet, {
    open: true,
    onClose: () => undefined,
    options: loaded!.options,
    selected: 'local/whisper-large-v3-turbo-int8',
    onPick: () => undefined,
  });
}

// The harness stub has no portal, so the sheet's backdrop is lifted over the whole page, as the other sheet scenarios do.
async function lift(page: Page) {
  await page.evaluate(() => {
    for (const el of document.querySelectorAll<HTMLElement>('*')) {
      if (getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0.4)') {
        el.style.position = 'fixed';
        el.style.zIndex = '100';
        const sheet = el.firstElementChild as HTMLElement | null;
        if (sheet) sheet.style.maxHeight = '90%';
      }
    }
  });
}

const base = {
  screen: () => SheetOnly,
  params: { group: 'languages' },
  nav: { title: 'Languages & transcription', back: true },
} as const;

const askAbout = (model: string, title: string) => async (page: Page) => {
  await page.getByRole('radio', { name: model, exact: true }).click();
  await page.getByText(title, { exact: true }).waitFor();
  await lift(page);
};

// The same list with the OpenRouter model one that knows no list of languages.
const throughOpenRouter: TranscriptionOptions = {
  ...offered,
  models: [
    ...offered.models.slice(0, 4),
    cloud(
      openRouterId,
      'OpenRouter',
      'openrouter.ai',
      'https://example.test/openrouter-policy',
      'whisper-large-v3',
      'Whisper large-v3',
      'About $0.11 an hour · many languages · through OpenRouter',
      [],
    ),
  ],
};

// P3, P4 and P4b: the model sheet, and the consent sheet that a cloud model opens.
export const scenarios: Record<(typeof names)[number], Scenario> = {
  'sx-picker': scenario({
    ...base,
    seed: seedPicker(offered),
    sheet: {
      open: async (page) => {
        await page.getByText('Speech model on your server', { exact: true }).waitFor();
        await lift(page);
      },
      ready: 'A change applies to recordings made from now on.',
    },
  }),
  'sx-picker-consent': scenario({
    ...base,
    seed: seedPicker(offered),
    sheet: {
      open: askAbout('OpenAI gpt-transcribe', 'Send meeting audio to OpenAI?'),
      ready: 'Send meeting audio to OpenAI?',
    },
  }),
  'sx-picker-openrouter': scenario({
    ...base,
    seed: seedPicker(throughOpenRouter),
    sheet: {
      open: askAbout('Whisper large-v3', 'Send meeting audio to OpenRouter?'),
      ready: 'Send meeting audio to OpenRouter?',
    },
  }),
};
