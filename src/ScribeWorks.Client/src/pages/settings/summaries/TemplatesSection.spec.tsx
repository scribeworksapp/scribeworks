import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { TemplatesSectionStory } from './TemplatesSectionStory';

const admin = 'summary-templates/templates-page-admin.json';
const member = 'summary-templates/templates-page-member.json';
const list = 'GET /api/summary-templates';
const interview = '5b1e0c3a-0000-4a6e-9d10-000000000002';

const calls = (page: Page) => page.evaluate(() => (window as unknown as { calls: string[] }).calls);
const row = (root: ReturnType<Page['locator']>, name: string) =>
  root.getByTestId('template-row').filter({ has: root.page().getByText(name, { exact: true }) });

test('admin: server and your templates with Changed and Reset', async ({ mount }) => {
  const component = await mount(<TemplatesSectionStory routes={{ [list]: admin }} />);

  await expect(component.getByRole('heading', { name: 'Server templates' })).toBeVisible();
  await expect(component.getByRole('heading', { name: 'Your templates' })).toBeVisible();
  await expect(component.getByRole('link', { name: 'New server template' })).toBeVisible();
  await expect(component.getByTestId('template-row')).toHaveCount(5);

  const changed = row(component, 'Interview');
  await expect(changed.getByText('Changed')).toBeVisible();
  await expect(changed.getByRole('button', { name: /Reset to built-in/ })).toBeVisible();
  await expect(changed.getByRole('link', { name: /Edit/ })).toHaveAttribute(
    'href',
    `/settings/summary-templates/${interview}`,
  );
  await expect(row(component, 'Meeting').getByRole('button', { name: /Reset/ })).toHaveCount(0);
  await expect(row(component, 'General').getByText('Fallback')).toBeVisible();
  await expect(row(component, 'Candidate debrief').getByText('from Interview')).toBeVisible();
  await expect(component.getByRole('link', { name: 'New template' })).toHaveAttribute(
    'href',
    '/settings/summary-templates/new',
  );
});

test('member: server rows offer View and Duplicate only', async ({ mount }) => {
  const component = await mount(<TemplatesSectionStory routes={{ [list]: member }} />);

  await expect(component.getByRole('link', { name: 'New server template' })).toHaveCount(0);
  const server = component.getByRole('table', { name: 'Server templates' });
  await expect(server.getByRole('link', { name: /View/ })).toHaveCount(4);
  await expect(server.getByRole('button', { name: /Duplicate/ })).toHaveCount(4);
  await expect(server.getByRole('link', { name: /Edit/ })).toHaveCount(0);
  await expect(server.getByRole('button', { name: /Reset|Delete/ })).toHaveCount(0);

  const yours = row(component, 'Candidate debrief');
  await expect(yours.getByRole('link', { name: /Edit/ })).toBeVisible();
  await expect(yours.getByRole('button', { name: /Delete/ })).toBeVisible();
});

test('duplicate adds a personal copy', async ({ mount, page }) => {
  const component = await mount(
    <TemplatesSectionStory
      routes={{
        [list]: admin,
        [`POST /api/summary-templates/${interview}/duplicate`]: 'summary-templates/template.json',
      }}
      after={{ [list]: '__fixtures__/summary-templates-admin-duplicated.json' }}
    />,
  );

  await row(component, 'Interview')
    .getByRole('button', { name: /Duplicate/ })
    .click();

  await expect(row(component, 'Meeting copy')).toBeVisible();
  await expect(component.getByTestId('template-row')).toHaveCount(6);
  expect(await calls(page)).toEqual([
    `GET /api/summary-templates`,
    `POST /api/summary-templates/${interview}/duplicate`,
    `GET /api/summary-templates`,
  ]);
});

test('delete asks, and Cancel keeps the row', async ({ mount, page }) => {
  const component = await mount(<TemplatesSectionStory routes={{ [list]: admin }} />);

  await row(component, 'Candidate debrief')
    .getByRole('button', { name: /^Delete/ })
    .click();
  await expect(component.getByText('Delete Candidate debrief?')).toBeVisible();
  await component.getByRole('button', { name: 'Cancel' }).click();

  await expect(row(component, 'Candidate debrief')).toBeVisible();
  expect((await calls(page)).filter((c) => c.startsWith('DELETE'))).toEqual([]);
});

test('delete, once confirmed, calls the API and refreshes', async ({ mount, page }) => {
  const component = await mount(
    <TemplatesSectionStory
      routes={{
        [list]: admin,
        'DELETE /api/summary-templates/5b1e0c3a-0000-4a6e-9d10-000000000008': { status: 204 },
      }}
    />,
  );

  await row(component, 'Candidate debrief')
    .getByRole('button', { name: /^Delete/ })
    .click();
  await component.getByRole('button', { name: 'Yes, delete' }).click();

  await expect
    .poll(async () => (await calls(page)).filter((c) => c.startsWith('GET')).length)
    .toBe(2);
  expect((await calls(page)).filter((c) => c.startsWith('DELETE'))).toEqual([
    'DELETE /api/summary-templates/5b1e0c3a-0000-4a6e-9d10-000000000008',
  ]);
});

test("a failed reset shows the server's words", async ({ mount }) => {
  const component = await mount(
    <TemplatesSectionStory
      routes={{
        [list]: admin,
        [`POST /api/summary-templates/${interview}/reset`]: {
          status: 400,
          file: 'summary-templates/template-error.json',
        },
      }}
    />,
  );

  await row(component, 'Interview')
    .getByRole('button', { name: /Reset to built-in/ })
    .click();

  await expect(component.getByRole('alert')).toHaveText('A template needs a name.');
  await expect(row(component, 'Interview')).toBeVisible();
});

test('a failed load shows the server words and no tables', async ({ mount }) => {
  const component = await mount(
    <TemplatesSectionStory
      routes={{ [list]: { status: 400, file: 'summary-templates/template-error.json' } }}
    />,
  );

  await expect(component.getByRole('alert')).toHaveText('A template needs a name.');
  await expect(component.getByRole('table')).toHaveCount(0);
});

test('an empty Your templates says so instead of an empty table', async ({ mount }) => {
  const component = await mount(
    <TemplatesSectionStory
      routes={{ [list]: '__fixtures__/summary-templates-yours-empty.json' }}
    />,
  );

  await expect(component.getByTestId('no-own-templates')).toContainText('no templates of your own');
  await expect(component.getByRole('table', { name: 'Your templates' })).toHaveCount(0);
  await expect(component.getByRole('table', { name: 'Server templates' })).toBeVisible();
});

test('Built-in does not wrap and Edit and Duplicate sit side by side', async ({ mount }) => {
  const component = await mount(<TemplatesSectionStory routes={{ [list]: admin }} />);

  const meeting = row(component, 'Meeting');
  const pill = meeting.getByText('Built-in', { exact: true });
  const pillBox = (await pill.boundingBox())!;
  expect(pillBox.height).toBeLessThan(30);
  const edit = (await meeting.getByRole('link', { name: /Edit/ }).boundingBox())!;
  const duplicate = (await meeting.getByRole('button', { name: /Duplicate/ }).boundingBox())!;
  expect(Math.abs(edit.y - duplicate.y)).toBeLessThan(4);
  expect(duplicate.x).toBeGreaterThan(edit.x + edit.width);
});
