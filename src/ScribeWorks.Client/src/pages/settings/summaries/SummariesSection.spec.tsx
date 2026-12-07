import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { SummariesSectionStory } from './SummariesSectionStory';

const admin = 'summary-settings/settings-admin.json';
const member = 'summary-settings/settings-member.json';
const base = 'GET /api/settings/summaries';

const calls = (page: Page) => page.evaluate(() => (window as unknown as { calls: string[] }).calls);

test('admin: fill in for Ollama sets the URL and hides the key', async ({ mount }) => {
  const component = await mount(<SummariesSectionStory routes={{ [base]: admin }} />);
  await expect(component.getByLabel('API key')).toBeVisible();

  await component.getByRole('button', { name: 'Ollama' }).click();

  await expect(component.getByLabel('Base URL')).toHaveValue('http://localhost:11434/v1');
  await expect(component.getByLabel('API key')).toHaveCount(0);
});

test('admin: locked base URL is read-only and names the variable', async ({ mount }) => {
  const component = await mount(
    <SummariesSectionStory
      routes={{ [base]: '__fixtures__/summary-settings-admin-locked.json' }}
    />,
  );

  const url = component.getByLabel('Base URL');
  await expect(url).toHaveAttribute('readonly', '');
  await expect(component.getByText('SCRIBEWORKS_LLM_BASE_URL')).toBeVisible();
  await expect(component.getByText('Change it there and restart.')).toBeVisible();
});

test('admin: test connection shows the 401 message', async ({ mount }) => {
  const component = await mount(
    <SummariesSectionStory
      routes={{
        [base]: admin,
        'POST /api/settings/summaries/test': 'summary-settings/test-connection-failed.json',
      }}
    />,
  );

  await component.getByRole('button', { name: 'Test connection' }).click();

  const result = component.getByTestId('test-result');
  await expect(result).toContainText("Couldn't connect: 401 Unauthorized");
  await expect(result).toContainText('openrouter.ai turned down the API key');
  await expect(component.getByRole('button', { name: 'Save' })).toBeEnabled();
});

test('admin: save sends the form', async ({ mount, page }) => {
  const component = await mount(
    <SummariesSectionStory routes={{ [base]: admin, 'PUT /api/settings/summaries': admin }} />,
  );

  await component.getByRole('button', { name: 'Save' }).click();

  await expect(component.getByText('Saved', { exact: true })).toBeVisible();
  const put = (await calls(page)).find((c) => c.startsWith('PUT /api/settings/summaries '));
  expect(JSON.parse(put!.slice('PUT /api/settings/summaries '.length))).toEqual({
    baseUrl: 'https://openrouter.ai/api/v1',
    apiKey: null,
    model: 'meta-llama/llama-3.1-8b-instruct',
    contextTokens: 8192,
    requestTimeoutSeconds: 120,
    autoSummarise: true,
    newPeopleMode: 'detect',
    newPeopleTemplateId: null,
  });
});

test('member: sees host, model and admin, no endpoint fields', async ({ mount }) => {
  const component = await mount(<SummariesSectionStory routes={{ [base]: member }} />);

  const note = component.getByTestId('summary-privacy');
  await expect(note).toContainText('openrouter.ai');
  await expect(note).toContainText('meta-llama/llama-3.1-8b-instruct');
  await expect(note).toContainText('Joel');
  await expect(component.getByLabel('Base URL')).toHaveCount(0);
  await expect(component.getByLabel('Model')).toHaveCount(0);
  await expect(component.getByRole('button', { name: 'Save' })).toHaveCount(0);
});

test('your default: switching to Always use sends mine', async ({ mount, page }) => {
  const component = await mount(
    <SummariesSectionStory
      routes={{ [base]: member, 'PUT /api/settings/summaries/mine': member }}
    />,
  );

  await component.getByLabel('Always use', { exact: true }).click();

  await expect
    .poll(async () =>
      (await calls(page)).find((c) => c.startsWith('PUT /api/settings/summaries/mine')),
    )
    .toBeTruthy();
  const put = (await calls(page)).find((c) => c.startsWith('PUT /api/settings/summaries/mine'))!;
  expect(JSON.parse(put.slice('PUT /api/settings/summaries/mine '.length))).toEqual({
    mode: 'fixed',
    templateId: '5b1e0c3a-0000-4a6e-9d10-000000000001',
  });
});

test('backfill: Summarise all, then Stop', async ({ mount, page }) => {
  const component = await mount(
    <SummariesSectionStory
      routes={{
        [base]: admin,
        'POST /api/settings/summaries/backfill': 'summary-settings/backfill-status.json',
      }}
    />,
  );

  await component.getByRole('button', { name: 'Summarise all 38' }).click();
  await expect(component.getByTestId('backfill-label')).toHaveText(
    'Summarising 38 recordings, oldest last.',
  );

  await component.getByRole('button', { name: 'Stop' }).click();
  await expect
    .poll(async () =>
      (await calls(page)).filter((c) => c.startsWith('POST /api/settings/summaries/backfill')),
    )
    .toEqual([
      'POST /api/settings/summaries/backfill {"action":"start"}',
      'POST /api/settings/summaries/backfill {"action":"stop"}',
    ]);
});

test('admin: save that returns 400 shows it beside the field', async ({ mount }) => {
  const component = await mount(
    <SummariesSectionStory
      routes={{
        [base]: admin,
        'PUT /api/settings/summaries': {
          status: 400,
          file: '__fixtures__/summary-settings-error-field.json',
        },
      }}
    />,
  );

  await component.getByRole('button', { name: 'Save' }).click();

  await expect(component.getByTestId('error-baseUrl')).toHaveText(
    'The base URL must start with http:// or https://.',
  );
});

test('member: a 403 never shows endpoint fields', async ({ mount }) => {
  const component = await mount(
    <SummariesSectionStory
      routes={{ [base]: { status: 403, file: 'summary-settings/settings-error.json' } }}
    />,
  );

  await expect(component.getByRole('alert')).toBeVisible();
  await expect(component.getByLabel('Base URL')).toHaveCount(0);
  await expect(component.getByRole('button', { name: 'Save' })).toHaveCount(0);
});

test('admin: locked request timeout is read-only and names the variable', async ({ mount }) => {
  const component = await mount(
    <SummariesSectionStory
      routes={{ [base]: '__fixtures__/summary-settings-admin-timeout-locked.json' }}
    />,
  );

  const timeout = component.getByLabel('Request timeout (seconds)');
  await expect(timeout).toHaveValue('300');
  await expect(timeout).toHaveAttribute('readonly', '');
  await expect(component.getByText('SCRIBEWORKS_LLM_TIMEOUT_SECONDS')).toBeVisible();
});

test('admin: request timeout shows its hint and is saved with the form', async ({
  mount,
  page,
}) => {
  const component = await mount(
    <SummariesSectionStory routes={{ [base]: admin, 'PUT /api/settings/summaries': admin }} />,
  );

  const timeout = component.getByLabel('Request timeout (seconds)');
  await expect(timeout).toHaveValue('120');
  await expect(
    component.getByText('How long to wait for one answer. Raise it for a slow local model.'),
  ).toBeVisible();
  await timeout.fill('300');
  await component.getByRole('button', { name: 'Save' }).click();

  await expect(component.getByText('Saved', { exact: true })).toBeVisible();
  const put = (await calls(page)).find((c) => c.startsWith('PUT /api/settings/summaries '))!;
  expect(JSON.parse(put.slice('PUT /api/settings/summaries '.length)).requestTimeoutSeconds).toBe(
    300,
  );
});

const put = 'PUT /api/settings/summaries';
const clearedKey = '__fixtures__/summary-settings-admin-key-removed.json';

test('admin: Remove key asks, then sends clearApiKey and shows no key', async ({ mount, page }) => {
  const component = await mount(
    <SummariesSectionStory routes={{ [base]: admin, [put]: clearedKey }} />,
  );

  await component.getByRole('button', { name: 'Remove key' }).click();
  await expect(component.getByText('Remove the saved key?')).toBeVisible();
  expect((await calls(page)).filter((c) => c.startsWith(put))).toEqual([]);
  await component.getByRole('button', { name: 'Yes, remove' }).click();

  await expect(component.getByRole('button', { name: 'Remove key' })).toHaveCount(0);
  await expect(component.getByLabel('API key')).toHaveValue('');
  const sent = (await calls(page)).find((c) => c.startsWith(`${put} `))!;
  expect(JSON.parse(sent.slice(put.length + 1)).clearApiKey).toBe(true);
});

test('admin: Cancel on Remove key keeps the key and sends nothing', async ({ mount, page }) => {
  const component = await mount(<SummariesSectionStory routes={{ [base]: admin }} />);

  await component.getByRole('button', { name: 'Remove key' }).click();
  await component.getByRole('button', { name: 'Cancel' }).click();

  await expect(component.getByLabel('API key')).toHaveValue('••••••••••••3f9a');
  expect((await calls(page)).filter((c) => c.startsWith('PUT'))).toEqual([]);
});

test('admin: a failed Remove key keeps the key and shows the error', async ({ mount }) => {
  const component = await mount(
    <SummariesSectionStory
      routes={{
        [base]: admin,
        [put]: { status: 400, file: 'summary-settings/settings-error.json' },
      }}
    />,
  );

  await component.getByRole('button', { name: 'Remove key' }).click();
  await component.getByRole('button', { name: 'Yes, remove' }).click();

  await expect(component.getByRole('alert')).toBeVisible();
  await expect(component.getByLabel('API key')).toHaveValue('••••••••••••3f9a');
  await expect(component.getByRole('button', { name: 'Remove key' })).toBeVisible();
});

test('admin: Connected shows only after a successful test', async ({ mount }) => {
  const component = await mount(
    <SummariesSectionStory
      routes={{
        [base]: admin,
        'POST /api/settings/summaries/test': 'summary-settings/test-connection-ok.json',
      }}
    />,
  );
  await expect(component.getByTestId('connected-pill')).toHaveCount(0);

  await component.getByRole('button', { name: 'Test connection' }).click();

  await expect(component.getByTestId('connected-pill')).toHaveText('Connected');
});

test('admin: Connected stays hidden after a failed test', async ({ mount }) => {
  const component = await mount(
    <SummariesSectionStory
      routes={{
        [base]: admin,
        'POST /api/settings/summaries/test': 'summary-settings/test-connection-failed.json',
      }}
    />,
  );

  await component.getByRole('button', { name: 'Test connection' }).click();

  await expect(component.getByTestId('test-result')).toBeVisible();
  await expect(component.getByTestId('connected-pill')).toHaveCount(0);
});

test('admin: a field locked by an environment variable shows the lock icon', async ({ mount }) => {
  const component = await mount(
    <SummariesSectionStory
      routes={{ [base]: '__fixtures__/summary-settings-admin-locked.json' }}
    />,
  );

  const note = component.getByText('Change it there and restart.').first();
  await expect(note.locator('..').locator('svg')).toHaveCount(1);
});

test('privacy note is an info panel with a lock icon and bullets', async ({ mount }) => {
  const component = await mount(<SummariesSectionStory routes={{ [base]: admin }} />);

  const note = component.getByTestId('summary-privacy');
  await expect(note.locator('svg')).toHaveCount(1);
  await expect(note.getByRole('listitem')).toHaveCount(3);
});

test('admin: Connected goes away when the base URL, model or key changes, or the key is removed', async ({
  mount,
}) => {
  const component = await mount(
    <SummariesSectionStory
      routes={{
        [base]: admin,
        [put]: clearedKey,
        'POST /api/settings/summaries/test': 'summary-settings/test-connection-ok.json',
      }}
    />,
  );
  const pill = component.getByTestId('connected-pill');
  const test = async () => {
    await component.getByRole('button', { name: 'Test connection' }).click();
    await expect(pill).toBeVisible();
  };

  await test();
  await component.getByLabel('Base URL').fill('https://example.com/v1');
  await expect(pill).toHaveCount(0);

  await component.getByLabel('Base URL').fill('https://openrouter.ai/api/v1');
  await test();
  await component.getByLabel('Model', { exact: true }).fill('other-model');
  await expect(pill).toHaveCount(0);

  await component.getByLabel('Model', { exact: true }).fill('meta-llama/llama-3.1-8b-instruct');
  await test();
  await component.getByRole('button', { name: 'Replace' }).click();
  await component.getByLabel('API key').fill('sk-new');
  await expect(pill).toHaveCount(0);
});

test('admin: Connected goes away after Remove key', async ({ mount }) => {
  const component = await mount(
    <SummariesSectionStory
      routes={{
        [base]: admin,
        [put]: clearedKey,
        'POST /api/settings/summaries/test': 'summary-settings/test-connection-ok.json',
      }}
    />,
  );
  await component.getByRole('button', { name: 'Test connection' }).click();
  await expect(component.getByTestId('connected-pill')).toBeVisible();

  await component.getByRole('button', { name: 'Remove key' }).click();
  await component.getByRole('button', { name: 'Yes, remove' }).click();

  await expect(component.getByRole('button', { name: 'Remove key' })).toHaveCount(0);
  await expect(component.getByTestId('connected-pill')).toHaveCount(0);
});
