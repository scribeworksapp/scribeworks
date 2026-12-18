import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { stubContract } from '../test-support/stubContract';
import { stubFetch } from '../test-support/stubFetch';
import type { RecordingPage } from './recordingsTypes';
import { transcriptionApi } from './transcription';
import type {
  AddCloudRequest,
  AvailableCloudModelView,
  CloudAllowedRequest,
  CloudModelRowView,
  ConsentRequest,
  DefaultRequest,
  EnabledRequest,
  LocalModelRowView,
  OfferRequest,
  SpeechModelOptionView,
  SpeechProviderView,
  TranscribeOnServerRequest,
  TranscriptionAdminView,
  TranscriptionOptionsView,
  TranscriptionStatsView,
} from './transcriptionTypes';

// Vitest runs from the package folder; the golden files are two folders up.
const folder = join(process.cwd(), '../contracts/transcription');
const read = <T>(file: string): T => JSON.parse(readFileSync(join(folder, file), 'utf8')) as T;
const keys = (value: object) => Object.keys(value).sort();

// Compile-time exact: a key added to or dropped from a type fails the build until its list follows.
const localKeys: Record<keyof LocalModelRowView, true> = {
  ref: true,
  id: true,
  name: true,
  languagesLabel: true,
  sizeLabel: true,
  needsLabel: true,
  place: true,
  progressPct: true,
  offered: true,
  isDefault: true,
  canOffer: true,
  greyedReason: true,
};
const cloudKeys: Record<keyof CloudModelRowView, true> = {
  ref: true,
  providerId: true,
  providerName: true,
  modelId: true,
  modelLabel: true,
  languagesLabel: true,
  priceLabel: true,
  offered: true,
  isDefault: true,
};
const adminKeys: Record<keyof TranscriptionAdminView, true> = {
  enabled: true,
  enabledNote: true,
  stats: true,
  localModels: true,
  memoryLabel: true,
  instancesLabel: true,
  storageLabel: true,
  storageNote: true,
  cloudAllowed: true,
  cloudNote: true,
  cloudModels: true,
  providers: true,
  defaultRef: true,
};
const statsKeys: Record<keyof TranscriptionStatsView, true> = {
  running: true,
  waiting: true,
  last7DaysLabel: true,
  failed: true,
};
const providerKeys: Record<keyof SpeechProviderView, true> = {
  id: true,
  name: true,
  kindLabel: true,
  host: true,
};
const optionsKeys: Record<keyof TranscriptionOptionsView, true> = {
  shown: true,
  offLabel: true,
  serverHost: true,
  defaultRef: true,
  models: true,
};
const optionKeys: Record<keyof SpeechModelOptionView, true> = {
  ref: true,
  name: true,
  where: true,
  providerName: true,
  providerHost: true,
  detailLabel: true,
  languages: true,
  isDefault: true,
  needsConsent: true,
  policyUrl: true,
  passesOn: true,
};
const availableKeys: Record<keyof AvailableCloudModelView, true> = {
  modelId: true,
  label: true,
  detailLabel: true,
  priceLabel: true,
  added: true,
};

function expectAdmin(view: TranscriptionAdminView) {
  expect(keys(view)).toEqual(keys(adminKeys));
  expect(keys(view.stats)).toEqual(keys(statsKeys));
  for (const row of view.localModels) expect(keys(row)).toEqual(keys(localKeys));
  for (const row of view.cloudModels) expect(keys(row)).toEqual(keys(cloudKeys));
  for (const provider of view.providers) expect(keys(provider)).toEqual(keys(providerKeys));
}

function expectOptions(view: TranscriptionOptionsView) {
  expect(keys(view)).toEqual(keys(optionsKeys));
  for (const model of view.models) expect(keys(model)).toEqual(keys(optionKeys));
}

describe('golden files in src/contracts/transcription', () => {
  it('has every golden file this test covers', () => {
    expect(readdirSync(folder).length).toBe(18);
  });

  it.each(['admin.json', 'admin-small-server.json', 'admin-cloud.json'])(
    '%s is a TranscriptionAdminView',
    (file) => expectAdmin(read<TranscriptionAdminView>(file)),
  );

  it.each(['options.json', 'options-off.json'])('%s is a TranscriptionOptionsView', (file) =>
    expectOptions(read<TranscriptionOptionsView>(file)),
  );

  it('cloud-available.json is an AvailableCloudModelView list', () => {
    for (const model of read<AvailableCloudModelView[]>('cloud-available.json'))
      expect(keys(model)).toEqual(keys(availableKeys));
  });

  it('the request goldens have the typed keys', () => {
    const add: AddCloudRequest = read('add-cloud-request.json');
    const allowed: CloudAllowedRequest = read('cloud-allowed-request.json');
    const consent: ConsentRequest = read('consent-request.json');
    const def: DefaultRequest = read('default-request.json');
    const enabled: EnabledRequest = read('enabled-request.json');
    const offer: OfferRequest = read('offer-request.json');
    expect(keys(add)).toEqual(['modelId', 'providerId']);
    expect(keys(allowed)).toEqual(['allowed']);
    expect(keys(consent)).toEqual(['providerId']);
    expect(keys(def)).toEqual(['ref']);
    expect(keys(enabled)).toEqual(['enabled']);
    expect(keys(offer)).toEqual(['offered', 'ref']);
  });

  it.each([
    ['error-model-in-use.json', 'model_in_use'],
    ['error-not-downloaded.json', 'not_downloaded'],
    ['error-too-big.json', 'too_big'],
    ['error-server-transcription-off.json', 'server_transcription_off'],
    ['error-no-audio-on-server.json', 'no_audio_on_server'],
    ['error-transcript-busy.json', 'transcript_busy'],
  ])('%s carries the error code %s', (file, code) => {
    expect(read<{ error: string }>(file).error).toBe(code);
  });
});

describe('transcriptionApi', () => {
  let restore = () => {};
  afterEach(() => {
    restore();
    vi.unstubAllGlobals();
  });

  it('asks the server to transcribe a recording again, K4', async () => {
    const golden = (file: string): unknown =>
      JSON.parse(readFileSync(join(folder, '../recordings', file), 'utf8'));
    const request = golden('transcribe-on-server-request.json') as TranscribeOnServerRequest;
    const { transcription } = golden('recording-page-server-queued.json') as RecordingPage;
    const fetchMock = stubFetch(202, transcription);

    expect(await transcriptionApi.transcribeOnServer('r 1', request)).toEqual(transcription);
    const [path, init] = fetchMock.mock.calls[0];
    expect(path).toBe('/api/recordings/r%201/transcription');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual(request);
  });

  it('reads and writes the admin page through the K7 routes', async () => {
    const page = 'transcription/admin.json';
    restore = stubContract({
      'GET /api/admin/transcription': page,
      'PUT /api/admin/transcription/enabled': page,
      'POST /api/admin/transcription/local/a-b/download': { status: 202, file: page },
      'DELETE /api/admin/transcription/local/a-b': page,
      'PUT /api/admin/transcription/offer': page,
      'PUT /api/admin/transcription/default': page,
      'PUT /api/admin/transcription/cloud-allowed': page,
      'GET /api/admin/transcription/cloud/available?providerId=p':
        'transcription/cloud-available.json',
      'POST /api/admin/transcription/cloud': page,
      'DELETE /api/admin/transcription/cloud?ref=cloud%2Fx': page,
      'GET /api/settings/transcription': 'transcription/options.json',
      'PUT /api/settings/transcription/consent': 'transcription/options.json',
    });

    expectAdmin(await transcriptionApi.get());
    expectAdmin(await transcriptionApi.setEnabled({ enabled: true }));
    expectAdmin(await transcriptionApi.download('a-b'));
    expectAdmin(await transcriptionApi.removeLocal('a-b'));
    expectAdmin(await transcriptionApi.offer({ ref: 'r', offered: true }));
    expectAdmin(await transcriptionApi.setDefault({ ref: 'r' }));
    expectAdmin(await transcriptionApi.setCloudAllowed({ allowed: true }));
    expect(await transcriptionApi.availableCloud('p')).toHaveLength(2);
    expectAdmin(await transcriptionApi.addCloud({ providerId: 'p', modelId: 'm' }));
    expectAdmin(await transcriptionApi.removeCloud('cloud/x'));
    expectOptions(await transcriptionApi.options());
    expectOptions(await transcriptionApi.consent({ providerId: 'p' }));
  });
});
