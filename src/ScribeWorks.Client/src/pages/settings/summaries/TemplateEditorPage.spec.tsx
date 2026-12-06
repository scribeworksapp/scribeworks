import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { TemplateEditorStory } from './TemplateEditorStory';

const id = '5b1e0c3a-0000-4a6e-9d10-000000000007';
const path = `/api/summary-templates/${id}`;
const admin = 'summary-templates/template.json';
const tryRoute = 'POST /api/summary-templates/try';

const calls = (page: Page) => page.evaluate(() => (window as unknown as { calls: string[] }).calls);
const route = (r: string) => ({ route: r });

test('editor: add, rename and reorder sections, then save', async ({ mount, page }) => {
  const component = await mount(
    <TemplateEditorStory routes={{ [`GET ${path}`]: admin, [`PUT ${path}`]: admin }} />,
    { hooksConfig: route(`/settings/summary-templates/${id}`) },
  );
  await expect(component.getByLabel('Section 1 heading')).toHaveValue('Overview');

  await component.getByRole('button', { name: '+ Add section' }).click();
  await component.getByLabel('Section 3 heading').fill('Follow-ups');
  await component.getByLabel('Section 3 instruction').fill('Action items.');
  await component.getByRole('button', { name: 'Move Follow-ups up' }).click();
  await component.getByLabel('Section 1 heading').fill('Summary');
  await component.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByTestId('list-page')).toBeVisible();
  const put = (await calls(page)).find((c) => c.startsWith('PUT'))!;
  const body = JSON.parse(put.slice(put.indexOf('{')));
  expect(body.sections.map((s: { heading: string }) => s.heading)).toEqual([
    'Summary',
    'Follow-ups',
    'Their problems',
  ]);
});

test('editor: member has no scope choice', async ({ mount }) => {
  const member = '__fixtures__/summary-template-member.json';
  const component = await mount(<TemplateEditorStory routes={{ [`GET ${path}`]: member }} />, {
    hooksConfig: route(`/settings/summary-templates/${id}`),
  });
  await expect(component.getByLabel('Name')).toHaveValue('Customer call');
  await expect(component.getByText('Who can use it')).toHaveCount(0);
  await expect(component.getByRole('radio')).toHaveCount(0);
});

test('editor: admin chooses scope, and ?scope=server defaults a new one', async ({
  mount,
  page,
}) => {
  const component = await mount(
    <TemplateEditorStory
      routes={{
        'GET /api/summary-templates/new': 'summary-templates/template-new.json',
        'POST /api/summary-templates': { status: 201, file: admin },
      }}
    />,
    { hooksConfig: route('/settings/summary-templates/new?scope=server') },
  );
  await expect(component.getByRole('radio', { name: 'Everyone on this server' })).toBeChecked();
  await component.getByLabel('Name').fill('X');
  await component.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('list-page')).toBeVisible();
  const post = (await calls(page)).find((c) => c.startsWith('POST'))!;
  expect(JSON.parse(post.slice(post.indexOf('{'))).scope).toBe('server');
});

test('editor: built-in shows Reset instead of Delete', async ({ mount }) => {
  const component = await mount(
    <TemplateEditorStory
      routes={{ [`GET ${path}`]: '__fixtures__/summary-template-builtin.json' }}
    />,
    { hooksConfig: route(`/settings/summary-templates/${id}`) },
  );
  await expect(component.getByRole('button', { name: 'Reset to built-in' })).toBeVisible();
  await expect(component.getByRole('button', { name: 'Delete template' })).toHaveCount(0);
});

test('editor: name error from the server shows beside Name', async ({ mount }) => {
  const component = await mount(
    <TemplateEditorStory
      routes={{
        [`GET ${path}`]: admin,
        [`PUT ${path}`]: { status: 400, file: 'summary-templates/template-error.json' },
      }}
    />,
    { hooksConfig: route(`/settings/summary-templates/${id}`) },
  );
  await component.getByRole('button', { name: 'Save' }).click();
  await expect(component.getByTestId('error-name')).toHaveText('A template needs a name.');
  await expect(component.getByTestId('error-whenToUse')).toHaveCount(0);
});

test('editor: /new loads the blank view', async ({ mount, page }) => {
  const component = await mount(
    <TemplateEditorStory
      routes={{ 'GET /api/summary-templates/new': 'summary-templates/template-new.json' }}
    />,
    { hooksConfig: route('/settings/summary-templates/new') },
  );
  await expect(component.getByLabel('Name')).toHaveValue('');
  await expect(component.getByRole('radio', { name: 'Just me' })).toBeChecked();
  await expect(component.getByRole('button', { name: 'Delete template' })).toHaveCount(0);
  expect(await calls(page)).toEqual(['GET /api/summary-templates/new']);
});

test('try it: runs on the picked recording and shows sections and time', async ({
  mount,
  page,
}) => {
  const component = await mount(
    <TemplateEditorStory
      routes={{ [`GET ${path}`]: admin, [tryRoute]: 'summary-templates/try-response.json' }}
    />,
    { hooksConfig: route(`/settings/summary-templates/${id}`) },
  );
  await component.getByRole('button', { name: 'Try on this recording' }).click();

  const result = component.getByTestId('try-result');
  await expect(result.getByText('Their problems')).toBeVisible();
  await expect(result.getByText('03:41')).toBeVisible();
  await expect(result.getByText('Took 6.2 s · 2 parts')).toBeVisible();
  const post = (await calls(page)).find((c) => c.startsWith('POST'))!;
  expect(JSON.parse(post.slice(post.indexOf('{'))).recordingId).toBe(
    '0193a7c2-0000-7000-8000-000000000001',
  );
});

test("try it: not set up shows the server's words", async ({ mount }) => {
  const component = await mount(
    <TemplateEditorStory
      routes={{
        [`GET ${path}`]: admin,
        [tryRoute]: { status: 409, file: '__fixtures__/summary-try-not-set-up.json' },
      }}
    />,
    { hooksConfig: route(`/settings/summary-templates/${id}`) },
  );
  await component.getByRole('button', { name: 'Try on this recording' }).click();
  await expect(component.getByTestId('try-it').getByRole('alert')).toHaveText(
    'Summaries are not set up yet. An admin adds a language model in Settings.',
  );
  await expect(component.getByTestId('try-result')).toHaveCount(0);
});
