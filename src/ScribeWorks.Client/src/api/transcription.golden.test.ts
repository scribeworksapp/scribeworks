import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { stubContract } from '../test-support/stubContract';
import { transcriptionApi } from './transcription';
import type {
  AddCloudRequest,
  AvailableCloudModelView,
  CloudAllowedRequest,
  ConsentRequest,
  DefaultRequest,
  EnabledRequest,
  OfferRequest,
  TranscriptionAdminView,
  TranscriptionOptionsView,
} from './transcriptionTypes';

// Vitest runs from the package folder; the golden files are two folders up.
const folder = join(process.cwd(), '../contracts/transcription');
const read = <T>(file: string): T => JSON.parse(readFileSync(join(folder, file), 'utf8')) as T;
const keys = (value: object) => Object.keys(value).sort();

const localKeys = [
  'canOffer', 'greyedReason', 'id', 'isDefault', 'languagesLabel', 'name', 'needsLabel', 'offered',
  'place', 'progressPct', 'ref', 'sizeLabel',
]; // prettier-ignore
const cloudKeys = [
  'isDefault', 'languagesLabel', 'modelId', 'modelLabel', 'offered', 'priceLabel', 'providerId',
  'providerName', 'ref',
]; // prettier-ignore

function expectAdmin(view: TranscriptionAdminView) {
  expect(keys(view)).toEqual(
    [
      'cloudAllowed', 'cloudModels', 'cloudNote', 'defaultRef', 'enabled', 'enabledNote',
      'instancesLabel', 'localModels', 'memoryLabel', 'providers', 'stats', 'storageLabel',
      'storageNote',
    ].sort(), // prettier-ignore
  );
  expect(keys(view.stats)).toEqual(['failed', 'last7DaysLabel', 'running', 'waiting']);
  for (const row of view.localModels) expect(keys(row)).toEqual(localKeys);
  for (const row of view.cloudModels) expect(keys(row)).toEqual(cloudKeys);
  for (const provider of view.providers)
    expect(keys(provider)).toEqual(['host', 'id', 'kindLabel', 'name']);
}

function expectOptions(view: TranscriptionOptionsView) {
  expect(keys(view)).toEqual(['defaultRef', 'models', 'offLabel', 'serverHost', 'shown']);
  for (const model of view.models)
    expect(keys(model)).toEqual(
      [
        'detailLabel', 'isDefault', 'languages', 'name', 'needsConsent', 'policyUrl',
        'providerHost', 'providerName', 'ref', 'where',
      ].sort(), // prettier-ignore
    );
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
      expect(keys(model)).toEqual(['added', 'detailLabel', 'label', 'modelId', 'priceLabel']);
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
  afterEach(() => restore());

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
