import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { stubFetch } from '../test-support/stubFetch';
import { aiApi } from './ai';
import type {
  AddProviderRequest,
  AiAlertView,
  AiSettingsView,
  DiscoverRequest,
  DiscoveryView,
  KeyCheckRequest,
  KeyCheckView,
  ModelTestRequest,
  ModelTestView,
  PickerView,
  PrivacyRequest,
  ProviderView,
  RecordingAiView,
  SampleRecordingView,
  TaskModelRequest,
  UpdateProviderRequest,
} from './aiTypes';
import type { UsageView } from './usageTypes';
import { usageApi } from './usage';

// Vitest runs from the package folder; the golden files are two folders up.
const folder = join(process.cwd(), '../contracts/ai');
const read = <T>(file: string): T => JSON.parse(readFileSync(join(folder, file), 'utf8')) as T;
const keys = (value: object) => Object.keys(value).sort();

const providerKeys = [
  'address', 'creditLabel', 'id', 'keyLast4', 'kind', 'kindLabel', 'limitLabel', 'locked',
  'modelCount', 'models', 'name', 'serverLabel', 'speechLabel', 'status', 'statusLabel', 'statusSince', 'where',
]; // prettier-ignore
const taskKeys = [
  'fallback', 'fallbackLabel', 'fallbackProviderName', 'fallbackWhere', 'locked', 'model',
  'modelLabel', 'note', 'perHourLabel', 'providerName', 'task', 'taskLabel', 'usesDefault', 'where',
]; // prettier-ignore

// A golden that parses into its type: the same keys, and nothing extra.
function expectSettings(view: AiSettingsView) {
  expect(keys(view)).toEqual(
    [
      'isAdmin', 'notSetUp', 'notSetUpNote', 'lockedByEnvironment', 'privacyNote',
      'denyDataCollection', 'denyDataCollectionNote', 'providers', 'tasks',
    ].sort(), // prettier-ignore
  );
  for (const provider of view.providers) expect(keys(provider)).toEqual(providerKeys);
  for (const task of view.tasks) expect(keys(task)).toEqual(taskKeys);
}
function expectProvider(view: ProviderView) {
  expect(keys(view)).toEqual(providerKeys);
  for (const model of view.models)
    expect(keys(model)).toEqual(
      ['contextLabel', 'contextTokens', 'enabled', 'label', 'modelId', 'splits'],
    ); // prettier-ignore
}
function expectRecordingAi(view: RecordingAiView) {
  expect(keys(view)).toEqual(['footnote', 'regenerate', 'tasks', 'totalLabel']);
  expect(keys(view.regenerate)).toEqual(['canPick', 'options']);
  for (const option of view.regenerate.options)
    expect(keys(option)).toEqual(['costLabel', 'label', 'model', 'subLabel', 'where']);
  for (const task of view.tasks)
    expect(keys(task)).toEqual(
      [
        'byFallback', 'costLabel', 'fallbackNote', 'label', 'modelLabel', 'providerName',
        'splitNote', 'task', 'tokensLabel', 'waitingFor', 'where',
      ].sort(), // prettier-ignore
    );
}
function expectUsage(view: UsageView) {
  expect(keys(view)).toEqual(
    ['byPerson', 'byTask', 'cards', 'footnote', 'month', 'monthLabel', 'months', 'scope'],
  ); // prettier-ignore
  for (const month of view.months)
    expect(keys(month)).toEqual(['barPct', 'costLabel', 'label', 'month', 'selected']);
  for (const card of view.cards) expect(keys(card)).toEqual(['note', 'title', 'value']);
  for (const row of view.byTask)
    expect(keys(row)).toEqual(
      ['audioLabel', 'callsLabel', 'costLabel', 'detail', 'label', 'tokensLabel', 'where'],
    ); // prettier-ignore
  for (const row of view.byPerson)
    expect(keys(row)).toEqual(
      ['audioLabel', 'callsLabel', 'costLabel', 'name', 'recordings', 'tokensLabel'],
    ); // prettier-ignore
}

// Only the phone calls quick setup; its golden test is the phone's src/core/admin/adminSetupApi.golden.test.ts.
const phoneOnly = ['quick-setup-request.json', 'quick-setup.json'];

describe('golden files in src/contracts/ai', () => {
  const files = readdirSync(folder).filter((f) => !phoneOnly.includes(f));

  it('has every golden file this test covers', () => {
    expect(files.length).toBe(24);
  });

  it.each(files.filter((f) => f.startsWith('settings-')))('%s is an AiSettingsView', (file) => {
    expectSettings(read<AiSettingsView>(file));
  });

  it('provider.json is a ProviderView', () => {
    expectProvider(read<ProviderView>('provider.json'));
  });

  it.each(['recording-ai.json', 'recording-ai-fallback-split.json', 'recording-ai-waiting.json'])(
    '%s is a RecordingAiView',
    (file) => {
      expectRecordingAi(read<RecordingAiView>(file));
    },
  );

  it.each(['usage-admin.json', 'usage-member.json'])('%s is a UsageView', (file) => {
    expectUsage(read<UsageView>(file));
  });

  it('discovery-ollama.json is a DiscoveryView', () => {
    const view = read<DiscoveryView>('discovery-ollama.json');
    expect(keys(view)).toEqual(['hint', 'models', 'serverLabel', 'summary']);
    for (const model of view.models)
      expect(keys(model)).toEqual(
        ['canChat', 'contextLabel', 'contextTokens', 'modelId', 'note', 'sizeLabel', 'splits'],
      ); // prettier-ignore
  });

  it('key-check.json is a KeyCheckView', () => {
    expect(keys(read<KeyCheckView>('key-check.json'))).toEqual(
      ['creditLabel', 'limitLabel', 'message', 'works'],
    ); // prettier-ignore
  });

  it('alerts.json is an AiAlertView list', () => {
    const alerts = read<AiAlertView[]>('alerts.json');
    expect(alerts.map((a) => a.code)).toEqual([
      'provider_unreachable',
      'key_refused',
      'no_credit',
      'model_gone',
    ]);
    for (const alert of alerts)
      expect(keys(alert)).toEqual(
        ['actionLabel', 'code', 'detail', 'providerId', 'since', 'title'],
      ); // prettier-ignore
  });

  it('picker.json is a PickerView', () => {
    const view = read<PickerView>('picker.json');
    expect(keys(view)).toEqual(
      ['counts', 'currentLabel', 'groups', 'hiddenCount', 'hiddenReason', 'showingLabel', 'title'],
    ); // prettier-ignore
    for (const row of view.groups.flatMap((g) => g.rows))
      expect(keys(row)).toEqual(
        [
          'contextLabel', 'inLabel', 'name', 'outLabel', 'perHourLabel', 'provider', 'ref',
          'slug', 'splits', 'where',
        ].sort(), // prettier-ignore
      );
  });

  it('samples.json is a SampleRecordingView list', () => {
    for (const sample of read<SampleRecordingView[]>('samples.json'))
      expect(keys(sample)).toEqual(['id', 'label']);
  });

  it('test-result.json is a ModelTestView', () => {
    expect(keys(read<ModelTestView>('test-result.json'))).toEqual(
      ['answeredLabel', 'note', 'sections', 'usageLabel'],
    ); // prettier-ignore
  });

  it('the request goldens carry the request types keys', () => {
    expect(keys(read<AddProviderRequest>('add-provider-request.json'))).toEqual(
      ['apiKey', 'baseUrl', 'kind', 'models', 'name', 'where'],
    ); // prettier-ignore
    expect(keys(read<UpdateProviderRequest>('update-provider-request.json'))).toEqual(
      ['apiKey', 'baseUrl', 'models', 'name', 'where'],
    ); // prettier-ignore
    expect(keys(read<DiscoverRequest>('discover-request.json'))).toEqual(['baseUrl', 'kind']);
    expect(keys(read<KeyCheckRequest>('key-check-request.json')).length).toBeGreaterThan(0);
    expect(keys(read<ModelTestRequest>('model-test-request.json'))).toEqual(
      ['model', 'recordingId', 'task'],
    ); // prettier-ignore
    expect(keys(read<PrivacyRequest>('privacy-request.json'))).toEqual(['denyDataCollection']);
    expect(keys(read<TaskModelRequest>('task-model-request.json'))).toEqual(['fallback', 'model']);
  });

  it('usage.csv starts with the fixed header', () => {
    const header = readFileSync(join(folder, 'usage.csv'), 'utf8').split('\n')[0];
    expect(header).toBe(
      'at,recording_id,task,kind,person,provider,model,where,input_tokens,output_tokens,cost_usd,cost_source,by_fallback,audio_ms',
    );
  });
});

describe('the clients call the paths of the contracts', () => {
  afterEach(() => vi.unstubAllGlobals());

  function sent(fetchMock: ReturnType<typeof stubFetch>) {
    const [path, init] = fetchMock.mock.calls[0];
    return { path, method: init.method, body: init.body ? JSON.parse(init.body) : undefined };
  }

  it('reads settings', async () => {
    const reply = read<AiSettingsView>('settings-admin.json');
    const fetchMock = stubFetch(200, reply);
    expect(await aiApi.settings()).toEqual(reply);
    expect(sent(fetchMock)).toMatchObject({ method: 'GET', path: '/api/settings/ai' });
  });

  it('adds a provider', async () => {
    const request = read<AddProviderRequest>('add-provider-request.json');
    const fetchMock = stubFetch(200, read<ProviderView>('provider.json'));
    await aiApi.addProvider(request);
    expect(sent(fetchMock)).toMatchObject({
      method: 'POST',
      path: '/api/settings/ai/providers',
      body: request,
    });
  });

  it('sets a task model', async () => {
    const request = read<TaskModelRequest>('task-model-request.json');
    const fetchMock = stubFetch(200, read<AiSettingsView>('settings-admin.json'));
    await aiApi.setTask('summary', request);
    expect(sent(fetchMock)).toMatchObject({
      method: 'PUT',
      path: '/api/settings/ai/tasks/summary',
      body: request,
    });
  });

  it('asks the picker with its filters', async () => {
    const fetchMock = stubFetch(200, read<PickerView>('picker.json'));
    await aiApi.models({ task: 'summary', where: 'local' });
    expect(sent(fetchMock).path).toBe('/api/settings/ai/models?task=summary&where=local');
  });

  it('reads a recording AI view', async () => {
    const fetchMock = stubFetch(200, read<RecordingAiView>('recording-ai.json'));
    await aiApi.recording('r 1');
    expect(sent(fetchMock).path).toBe('/api/recordings/r%201/ai');
  });

  it('reads usage for a month', async () => {
    const fetchMock = stubFetch(200, read<UsageView>('usage-admin.json'));
    await usageApi.get('2026-12');
    expect(sent(fetchMock).path).toBe('/api/settings/usage?month=2026-12');
  });
});
