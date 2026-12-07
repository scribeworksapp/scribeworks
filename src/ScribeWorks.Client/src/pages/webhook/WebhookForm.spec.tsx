import { expect, test } from '@playwright/experimental-ct-react';
import { WebhookFormStory, type WebhookFormStoryWindow } from './WebhookFormStory';

const HOOK = '/api/webhooks/wh_7Hc2Lq';
const told = (page: import('playwright').Page) =>
  page.evaluate(() => (window as unknown as WebhookFormStoryWindow).told);
const calls = (page: import('playwright').Page) => page.evaluate(() => window.calls!);
const writes = async (page: import('playwright').Page) =>
  (await calls(page)).filter((c) => !c.startsWith('GET'));

test('form: a new webhook starts empty and saves with create', async ({ mount, page }) => {
  const component = await mount(<WebhookFormStory start="new" />);

  await expect(component.getByLabel('Name', { exact: true })).toHaveValue('');
  await expect(component.getByLabel('Endpoint URL', { exact: true })).toHaveValue('');
  await expect(component.getByTestId('events-count')).toHaveText('0 of 6');
  await expect(component.getByRole('button', { name: 'Delete webhook' })).toHaveCount(0);
  expect(await writes(page)).toEqual([]);

  await component.getByLabel('Name', { exact: true }).fill('Notes');
  await component.getByLabel('Endpoint URL', { exact: true }).fill('https://example.com/hook');
  await component.getByRole('checkbox', { name: /transcript\.ready/ }).check();
  await component.getByRole('button', { name: 'Add webhook' }).click();

  await expect.poll(() => told(page)).toEqual(['created wh_7Hc2Lq']);
  expect(await writes(page)).toEqual(['POST /api/webhooks']);
});

test('form: an existing webhook shows its values and saves with update', async ({
  mount,
  page,
}) => {
  const component = await mount(<WebhookFormStory start="edit" />);

  await expect(component.getByLabel('Name', { exact: true })).toHaveValue('Notion meeting notes');
  await expect(component.getByLabel('Endpoint URL', { exact: true })).toHaveValue(
    'https://hooks.zapier.com/hooks/catch/1840221/3kq9z/',
  );
  await expect(component.getByTestId('events-count')).toHaveText('2 of 6');
  await expect(component.getByRole('switch', { name: /Active/ })).toBeChecked();

  await component.getByLabel('Name', { exact: true }).fill('Renamed');
  await component.getByRole('button', { name: 'Save changes' }).click();

  await expect(component.getByText('Saved', { exact: true })).toBeVisible();
  await expect.poll(() => told(page)).toEqual(['saved']);
  expect(await writes(page)).toEqual([`PATCH ${HOOK}`]);
});

test('form: an event whose feature is off is greyed out and says why', async ({ mount }) => {
  const component = await mount(<WebhookFormStory start="edit" />);

  const cleanup = component.getByRole('checkbox', { name: /cleanup\.ready/ });
  await expect(cleanup).toBeDisabled();
  await expect(cleanup).not.toBeChecked();
  const option = component.getByTestId('event-option').filter({ hasText: 'cleanup.ready' });
  await expect(option).toContainText('Not on this server yet');
  await expect(option).toContainText('Nothing on this server sends it yet.');
});

test('form: Select all ticks only the available events', async ({ mount }) => {
  const component = await mount(<WebhookFormStory start="new" />);

  await component.getByRole('button', { name: 'Select all' }).click();

  await expect(component.getByTestId('events-count')).toHaveText('3 of 6');
  for (const type of ['recording.uploaded', 'transcript.ready', 'recording.deleted'])
    await expect(
      component.getByRole('checkbox', { name: new RegExp(type.replace('.', '\\.')) }),
    ).toBeChecked();
  for (const type of ['cleanup', 'summary', 'speakers'])
    await expect(
      component.getByRole('checkbox', { name: new RegExp(`^${type}`) }),
    ).not.toBeChecked();
});

test('form: the preview follows the payload choice', async ({ mount }) => {
  const component = await mount(<WebhookFormStory start="edit" />);
  const preview = component.getByTestId('payload-preview');

  await expect(preview).toContainText('"fetch_url"');
  await expect(preview).not.toContainText('"format": "text"');

  await component.getByRole('radio', { name: /Include the text/ }).check();
  await expect(preview).toContainText('"format": "text"');

  await component.getByRole('radio', { name: /IDs and a link/ }).check();
  await expect(preview).not.toContainText('"format": "text"');
});

test('form: with no event ticked the preview asks for one', async ({ mount }) => {
  const component = await mount(<WebhookFormStory start="new" />);

  await expect(component.getByText("Pick an event to see what's sent.")).toBeVisible();
  await component.getByRole('checkbox', { name: /transcript\.ready/ }).check();
  await expect(component.getByTestId('payload-preview')).toContainText('"transcript.ready"');
});

test("form: a private address shows the server's sentence under the URL", async ({ mount }) => {
  const sentence =
    'That address is on a private network. Ask an admin to add it as a server webhook.';
  const component = await mount(
    <WebhookFormStory start="edit" failWith={{ status: 400, error: sentence }} />,
  );

  await component.getByLabel('Endpoint URL', { exact: true }).fill('https://10.0.0.5/hook');
  await component.getByRole('button', { name: 'Save changes' }).click();

  const alert = component.getByRole('alert');
  await expect(alert).toHaveText(sentence);
  await expect(component.getByLabel('Endpoint URL', { exact: true })).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await expect(component.getByLabel('Endpoint URL', { exact: true })).toHaveValue(
    'https://10.0.0.5/hook',
  );
});

test("form: a member can't choose the scope", async ({ mount }) => {
  const component = await mount(<WebhookFormStory start="new" />);

  await expect(component.getByRole('radio', { name: 'Your recordings' })).toHaveCount(0);
  await expect(component.getByTestId('scope-text')).toHaveText('Your recordings');
});

test('form: an admin chooses the scope of a new webhook only', async ({ mount }) => {
  const admin = await mount(<WebhookFormStory start="new" patch={{ canChooseScope: true }} />);
  await expect(admin.getByRole('radio', { name: 'Every recording on this server' })).toBeVisible();
});

test('form: Delete asks first, then removes', async ({ mount, page }) => {
  const component = await mount(<WebhookFormStory start="edit" />);

  await component.getByRole('button', { name: 'Delete webhook' }).click();
  await expect(component.getByRole('dialog')).toContainText('Delete Notion meeting notes?');
  expect(await writes(page)).toEqual([]);

  await component.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();

  await expect.poll(() => told(page)).toEqual(['deleted']);
  expect(await writes(page)).toEqual([`DELETE ${HOOK}`]);
});

test('form: a save that fails keeps what was typed and says why', async ({ mount, page }) => {
  const component = await mount(
    <WebhookFormStory start="edit" failWith={{ status: 400, error: 'Pick at least one event.' }} />,
  );

  await component.getByLabel('Name', { exact: true }).fill('Changed name');
  await component.getByRole('radio', { name: /Include the text/ }).check();
  await component.getByRole('button', { name: 'Save changes' }).click();

  await expect(component.getByRole('alert')).toHaveText('Pick at least one event.');
  await expect(component.getByLabel('Name', { exact: true })).toHaveValue('Changed name');
  await expect(component.getByRole('radio', { name: /Include the text/ })).toBeChecked();
  await expect(component.getByText('Saved', { exact: true })).toHaveCount(0);
  expect(await told(page)).toEqual([]);
});

test('form: an error that is about no field shows above the buttons', async ({ mount }) => {
  const component = await mount(
    <WebhookFormStory start="edit" failWith={{ status: 500, error: 'Something broke.' }} />,
  );

  await component.getByRole('button', { name: 'Save changes' }).click();
  await expect(component.getByRole('alert')).toHaveText('Something broke.');
});

test('form: the https hint shows for a personal webhook and not for a server one', async ({
  mount,
}) => {
  const personal = await mount(<WebhookFormStory start="edit" />);
  await expect(personal).toContainText('Must start with https.');
  await personal.unmount();

  const server = await mount(<WebhookFormStory start="edit" patch={{ scope: 'server' }} />);
  await expect(server).toContainText('ScribeWorks sends a POST with a JSON body to this address.');
  await expect(server).not.toContainText('Must start with https.');
});
