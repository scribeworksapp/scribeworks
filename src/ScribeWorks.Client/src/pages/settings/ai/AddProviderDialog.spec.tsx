import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import type {
  AiSettingsView,
  DiscoveryView,
  KeyCheckView,
  ProviderView,
} from '../../../api/aiTypes';
import { aiGolden } from '../../../test-support/aiGolden';
import { AddProviderDialog } from './AddProviderDialog';

const provider = aiGolden<ProviderView>('provider');
const discovery = aiGolden<DiscoveryView>('discovery-ollama');
const keyCheck = aiGolden<KeyCheckView>('key-check');
const settings = aiGolden<AiSettingsView>('settings-admin');

const fail = (page: Page, url: string, code: string) =>
  page.route(url, (route) => route.fulfill({ status: 400, json: { error: code } }));

async function openTile(page: Page, name: string) {
  await page.getByTestId(`tile-${name}`).click();
}

test('Local_FindModels_ShouldListAndTickModels', async ({ mount, page }) => {
  await page.route('**/api/settings/ai/discover', (r) => r.fulfill({ json: discovery }));
  await mount(<AddProviderDialog onSaved={() => undefined} onClose={() => undefined} />);
  await page.getByLabel('Address').fill('http://10.0.4.12:11434');
  await page.getByRole('button', { name: 'Find models' }).click();
  await expect(page.getByText(discovery.summary)).toBeVisible();
  await expect(page.getByTestId('found-models').getByRole('row')).toHaveCount(6);
  await expect(page.getByLabel('gemma3:12b')).toBeChecked();
  await expect(page.getByLabel('nomic-embed-text')).toBeDisabled();
  await expect(page.getByText("Not a chat model, can't be used")).toBeVisible();
  await page.getByLabel('qwen3:8b').uncheck();
  await expect(page.getByLabel('qwen3:8b')).not.toBeChecked();
});

test('Local_NoModelList_ShouldShowS18', async ({ mount, page }) => {
  await fail(page, '**/api/settings/ai/discover', 'no_model_list');
  await mount(<AddProviderDialog onSaved={() => undefined} onClose={() => undefined} />);
  await page.getByLabel('Address').fill('http://studio.lan:1234');
  await page.getByRole('button', { name: 'Find models' }).click();
  await expect(page.getByTestId('find-error')).toContainText(
    'No model list at http://studio.lan:1234',
  );
  await expect(page.getByTestId('find-error')).toContainText('not only on localhost');
});

test('Local_Unreachable_ShouldSayWhy', async ({ mount, page }) => {
  await fail(page, '**/api/settings/ai/discover', 'unreachable');
  await mount(<AddProviderDialog onSaved={() => undefined} onClose={() => undefined} />);
  await page.getByLabel('Address').fill('http://10.0.4.99:11434');
  await page.getByRole('button', { name: 'Find models' }).click();
  await expect(page.getByTestId('find-error')).toContainText(
    'could not reach http://10.0.4.99:11434',
  );
});

test('OpenRouter_CheckKey_ShouldShowCreditAndLimit', async ({ mount, page }) => {
  let body: unknown;
  await page.route('**/api/settings/ai', (r) => r.fulfill({ json: settings }));
  await page.route('**/api/settings/ai/openrouter/check', (r) => {
    body = r.request().postDataJSON();
    return r.fulfill({ json: keyCheck });
  });
  await mount(<AddProviderDialog onSaved={() => undefined} onClose={() => undefined} />);
  await openTile(page, 'openrouter');
  await page.getByLabel('OpenRouter key').fill('sk-or-v1-abc');
  await page.getByRole('button', { name: 'Check key' }).click();
  await expect(page.getByTestId('key-check')).toContainText('The key works');
  await expect(page.getByTestId('key-check')).toContainText(keyCheck.creditLabel);
  await expect(page.getByTestId('key-check')).toContainText(keyCheck.limitLabel ?? '');
  expect(body).toEqual({ apiKey: 'sk-or-v1-abc', providerId: null });
});

test('OpenRouter_KeyRefused_ShouldSayWhy', async ({ mount, page }) => {
  await page.route('**/api/settings/ai', (r) => r.fulfill({ json: settings }));
  await fail(page, '**/api/settings/ai/openrouter/check', 'key_refused');
  await mount(<AddProviderDialog onSaved={() => undefined} onClose={() => undefined} />);
  await openTile(page, 'openrouter');
  await page.getByLabel('OpenRouter key').fill('nope');
  await page.getByRole('button', { name: 'Check key' }).click();
  await expect(page.getByTestId('key-check-error')).toContainText('OpenRouter refused this key');
});

test('OpenRouter_PrivacySwitch_ShouldPutPrivacy', async ({ mount, page }) => {
  let body: unknown;
  await page.route('**/api/settings/ai', (r) => r.fulfill({ json: settings }));
  await page.route('**/api/settings/ai/privacy', (r) => {
    body = r.request().postDataJSON();
    return r.fulfill({ json: { ...settings, denyDataCollection: false } });
  });
  await mount(<AddProviderDialog onSaved={() => undefined} onClose={() => undefined} />);
  await openTile(page, 'openrouter');
  const box = page.getByLabel(/Only use hosts that don't keep the text/);
  await expect(box).toBeChecked();
  await box.uncheck();
  await expect(box).not.toBeChecked();
  expect(body).toEqual({ denyDataCollection: false });
});

test('Custom_ShouldSendWhereAndPrices', async ({ mount, page }) => {
  let body: unknown;
  await page.route('**/api/settings/ai/providers', (r) => {
    body = r.request().postDataJSON();
    return r.fulfill({ json: provider });
  });
  await mount(<AddProviderDialog onSaved={() => undefined} onClose={() => undefined} />);
  await openTile(page, 'custom');
  await page.getByLabel('Name').fill('Northwind Azure EU');
  await page.getByLabel('Base URL').fill('https://nw-eu.openai.azure.example/v1');
  await page.getByLabel('Key', { exact: true }).fill('example-key-c21e');
  await page.getByLabel('Model', { exact: true }).fill('gpt-5-mini');
  await page.getByLabel('Context length').fill('128,000');
  await page.getByLabel('$ in / M tokens').fill('0.25');
  await page.getByLabel('$ out / M tokens').fill('2.00');
  await page.getByLabel('On my network').check();
  await page.getByRole('button', { name: 'Add provider' }).click();
  await expect.poll(() => body).toBeTruthy();
  expect(body).toEqual({
    kind: 'custom',
    name: 'Northwind Azure EU',
    baseUrl: 'https://nw-eu.openai.azure.example/v1',
    apiKey: 'example-key-c21e',
    where: 'local',
    models: [
      {
        modelId: 'gpt-5-mini',
        contextTokens: 128000,
        priceInPerMillion: 0.25,
        priceOutPerMillion: 2,
      },
    ],
  });
});

test('Save_InvalidUrl_ShouldSayWhy', async ({ mount, page }) => {
  let saved = 0;
  await fail(page, '**/api/settings/ai/providers', 'invalid_url');
  await mount(<AddProviderDialog onSaved={() => (saved += 1)} onClose={() => undefined} />);
  await openTile(page, 'custom');
  await page.getByLabel('Base URL').fill('not a url');
  await page.getByRole('button', { name: 'Add provider' }).click();
  await expect(page.getByRole('alert')).toContainText('not a web address');
  expect(saved).toBe(0);
});

test('Edit_ShouldPrefillWithoutTheKey', async ({ mount, page }) => {
  const custom = settings.providers.find((p) => p.kind === 'custom')!;
  let body: Record<string, unknown> | undefined;
  await page.route('**/api/settings/ai', (r) => r.fulfill({ json: settings }));
  await page.route(`**/api/settings/ai/providers/${custom.id}`, (r) => {
    body = r.request().postDataJSON();
    return r.fulfill({ json: custom });
  });
  await mount(
    <AddProviderDialog
      providerId={custom.id}
      onSaved={() => undefined}
      onClose={() => undefined}
    />,
  );
  await expect(page.getByLabel('Name')).toHaveValue(custom.name);
  await expect(page.getByLabel('Base URL')).toHaveValue(custom.address ?? '');
  await expect(page.getByLabel('Key', { exact: true })).toHaveValue('');
  await expect(page.getByTestId('tile-custom')).toHaveCount(0);
  await page.getByRole('button', { name: 'Save provider' }).click();
  await expect.poll(() => body).toBeTruthy();
  expect(body?.apiKey).toBeNull();
  expect(body).not.toHaveProperty('kind');
});

test('Save_ShouldCallOnSaved', async ({ mount, page }) => {
  let saved = 0;
  await page.route('**/api/settings/ai/discover', (r) => r.fulfill({ json: discovery }));
  await page.route('**/api/settings/ai/providers', (r) => r.fulfill({ json: provider }));
  await mount(<AddProviderDialog onSaved={() => (saved += 1)} onClose={() => undefined} />);
  await page.getByLabel('Name').fill('Office GPU');
  await page.getByLabel('Address').fill('http://10.0.4.12:11434');
  await page.getByRole('button', { name: 'Find models' }).click();
  await page.getByText(discovery.summary).waitFor();
  await page.getByRole('button', { name: 'Add provider' }).click();
  await expect.poll(() => saved).toBe(1);
});

test('Cancel calls onClose', async ({ mount, page }) => {
  let closed = 0;
  await mount(<AddProviderDialog onSaved={() => undefined} onClose={() => (closed += 1)} />);
  await page.getByTestId('add-provider-cancel').click();
  expect(closed).toBe(1);
});
