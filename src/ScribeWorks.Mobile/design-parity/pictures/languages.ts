// The phone page pictures for languages and speech models: the Languages & transcription group, the speech model sheet
// and the Transcribe again sheet. See README.md. The app's modules load lazily, inside `seed`.
import type { Page } from '@playwright/test';
import type { Services } from '../../src/services/Services';
import type { SummaryCard } from '../../src/core/summary/types';
import { harness } from '../harnessState';
import { scenario } from '../areas/lazy';
import type { Scenario } from '../scenario';

const nav = { title: 'Languages & transcription', back: true };
const whisperSmall = 'whisper-small';

// Alex signed in, with English and Thai on and Japanese off, and Whisper small on the phone.
const seedLanguageList = (downloaded: string[]) => (s: typeof import('../seeds')) => async () => ({
  ...(await s.seedSpeech(
    [
      { code: 'en', on: true },
      { code: 'th', on: true },
      { code: 'ja', on: false },
    ],
    whisperSmall,
    downloaded,
  )),
  ...(await import('./sample')).seedSession(),
});

// The harness stub has no portal, so the sheet is lifted over the whole page, as the other sheet scenes do.
async function openModelSheet(page: Page) {
  await page.getByTestId('speech-model-row').click();
  await page
    .getByText('A change applies to recordings transcribed from now on.', { exact: true })
    .waitFor();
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

// The supplier call, as the web pictures have it: 18:42 from the phone microphone on Friday 4 December, heard in English,
// then English and Thai from 5:00, then English again from 12:40. [start in seconds, text, Thai?]
const supplierLines: [number, string, boolean][] = [
  [
    0,
    'Thanks for joining. We would like to confirm the delivery dates for the March order.',
    false,
  ],
  [120, 'The first shipment can leave on the tenth, if the deposit arrives this week.', false],
  [300, 'ขอบคุณครับ เรื่องมัดจำผมจะโอนให้วันพรุ่งนี้', true],
  [480, 'ส่วนใบเสนอราคาฉบับสุดท้าย ผมส่งให้ทางอีเมลแล้วครับ', true],
  [760, 'Good. We will send the signed order form by Wednesday.', false],
  [940, 'Please also confirm the packaging size for the second shipment.', false],
];
const supplierEndS = 1122;

async function seedSupplierCall(): Promise<Partial<Services>> {
  const sample = await import('./sample');
  const [{ createFakeSpeakersApi }, { createFakeRecordingsApi }] = await Promise.all([
    import('../../src/core/speakers/fakeSpeakersApi'),
    import('../../src/core/upload/fakeUpload'),
  ]);
  const home = await sample.seedRecordings();
  const repo = home.repo!;
  const row = (await repo.list()).find((r) => r.title === 'Supplier call, Bangkok')!;
  await repo.update(row.id, {
    language: 'en',
    words: 2310,
    serverId: 'server-2',
    audioUri: 'file:///harness/supplier.m4a',
    audioUploaded: true,
    engine: 'sherpa-onnx:whisper-small',
    uploadedAt: '2026-12-04T11:41:00+07:00',
    languages: [
      { fromMs: 0, codes: ['en'] },
      { fromMs: 300_000, codes: ['en', 'th'] },
      { fromMs: 760_000, codes: ['en'] },
    ],
  });
  await repo.clearSegments(row.id);
  const end = (i: number) => (supplierLines[i + 1]?.[0] ?? supplierEndS) * 1000;
  await repo.appendSegments(
    row.id,
    supplierLines.map(([start, text, thai], i) => ({
      startMs: start * 1000,
      endMs: end(i),
      text,
      language: thai ? 'th' : 'en',
    })),
  );
  // The server's copy has the same lines and no speakers, so the page draws the plain transcript.
  const speakers = createFakeSpeakersApi();
  speakers.get = async () => ({
    speakers: {
      state: 'none',
      progressPct: null,
      statusLabel: null,
      errorLabel: null,
      foundLabel: null,
      engineLabel: null,
      fixesLabel: null,
      shortLabel: null,
      source: null,
      sourceTag: null,
      footerLabel: null,
      peopleLabel: null,
      peopleCount: null,
      matchNote: null,
      rows: [],
      timeline: [],
    },
    segments: supplierLines.map(([start, text, thai], i) => ({
      index: i,
      startMs: start * 1000,
      endMs: end(i),
      timeLabel: `${Math.floor(start / 60)}:${String(start % 60).padStart(2, '0')}`,
      text,
      speakerId: null,
      languageTag: thai ? 'TH' : null,
    })),
    audioUrl: null,
  });
  const api = createFakeRecordingsApi();
  const card = (await import('../../../contracts/summaries/summary-card-ready-owners.json'))
    .default;
  const item = (text: string, atS: number) => ({
    text,
    owner: null,
    noOwnerSaid: false,
    atMs: atS * 1000,
    atLabel: `${String(Math.floor(atS / 60)).padStart(2, '0')}:${String(atS % 60).padStart(2, '0')}`,
    ownerSpeakerId: null,
  });
  api.summaries.set('server-2', {
    ...(card as unknown as SummaryCard),
    madeLabel: 'Made 4 Dec 11:43',
    overview:
      'The supplier can ship the first part of the March order on the tenth once the deposit arrives. Both sides will exchange the signed order form and the packaging size by Wednesday.',
    sections: [
      {
        heading: 'Key points',
        items: [
          item('The first shipment can leave on the tenth if the deposit arrives this week.', 120),
        ],
      },
      { heading: 'Decisions', items: [item('The supplier transfers the deposit tomorrow.', 300)] },
    ],
    markdown: null,
    copyText: null,
    details: null,
  });
  const seeds = await import('../seeds');
  const { models } = await seeds.seedLanguages(
    [
      { code: 'en', on: true },
      { code: 'th', on: true },
      { code: 'ja', on: false },
    ],
    whisperSmall,
  );
  harness.params = { id: row.id };
  harness.player = { playing: false, currentTime: 0 };
  return { ...home, ...sample.seedSession(), speakers, api, models };
}

// Taps a tab of the recording page by its label.
const openTab = (label: string) => async () => {
  await new Promise((resolve) => setTimeout(resolve, 150));
  const tab = [...document.querySelectorAll<HTMLElement>('[role="tab"], [role="button"]')].find(
    (el) => el.textContent?.trim() === label,
  );
  tab?.click();
  await new Promise((resolve) => setTimeout(resolve, 150));
};

// Server transcription on for this person: the models their server offers, one of them the default.
const seedServerTranscription =
  (downloaded: string[]) => (s: typeof import('../seeds')) => async () => {
    const { createFakeServerTranscriptionSettings } =
      await import('../../src/core/transcription/fakeServerTranscriptionSettings');
    const options = {
      shown: true,
      offLabel: null,
      serverHost: 'scribe.example.com',
      defaultRef: 'local/whisper-large-v3-turbo-int8',
      models: [
        ['local/whisper-large-v3-turbo-int8', 'Whisper large-v3-turbo · int8', '99 languages'],
        ['local/parakeet-tdt-0.6b-v3-int8', 'Parakeet TDT 0.6B v3 · int8', '25 European languages'],
      ].map(([ref, name, languages], i) => ({
        ref,
        name,
        where: 'server' as const,
        providerName: null,
        providerHost: null,
        detailLabel: `${languages} · runs on this server`,
        languages: ['en', 'th'],
        isDefault: i === 0,
        needsConsent: false,
        policyUrl: null,
        passesOn: false,
      })),
    };
    return {
      ...(await seedLanguageList(downloaded)(s)()),
      serverTranscriptionSettings: createFakeServerTranscriptionSettings({ on: true, model: null }),
      transcriptionOptions: {
        get: () => options,
        ready: async () => undefined,
        subscribe: () => () => undefined,
        refresh: async () => undefined,
      },
    };
  };

export const scenarios: Record<string, Scenario> = {
  // The Languages & transcription group with Transcribe on your server on.
  'pic-phone-server-transcription': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'languages' },
    seed: (s) => seedServerTranscription([whisperSmall])(s),
    nav,
    tabBar: 'settings',
  }),
  'pic-phone-languages': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'languages' },
    seed: (s) => seedLanguageList([whisperSmall])(s),
    nav,
    tabBar: 'settings',
  }),
  'pic-phone-speech-models': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'languages' },
    seed: (s) => seedLanguageList([whisperSmall])(s),
    nav,
    sheet: {
      open: openModelSheet,
      ready: 'A change applies to recordings transcribed from now on.',
    },
  }),
  // The sheet from a recording's menu, on the supplier call: English, then English and Thai from 5:00, then English again.
  'pic-phone-transcribe-again': scenario({
    screen: (s) => s.recordingAt1048,
    nav: { title: 'Supplier call, Bangkok', back: true },
    seed: () => seedSupplierCall,
    after: () => openTab('Transcript'),
    sheet: {
      open: async (page) => {
        await page.getByRole('button', { name: 'More', exact: true }).click();
        await page.getByText('Transcribe again', { exact: true }).click();
      },
      ready: 'As recorded',
    },
  }),
};
