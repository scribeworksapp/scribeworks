import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import type {
  ModelRefView,
  ModelTestView,
  PickerView,
  SampleRecordingView,
} from '../../../api/aiTypes';
import { aiGolden } from '../../../test-support/aiGolden';
import { ModelPicker } from './ModelPicker';

const picker = aiGolden<PickerView>('picker');
const rows = picker.groups.flatMap((group) => group.rows);
const local = rows[0];
const cloud = rows[2];
const rowId = (ref: ModelRefView) => `picker-row-${ref.providerId}:${ref.modelId}`;

// Serves the picker golden, filtered the way the server would for q and where.
async function serve(page: Page, queries: URLSearchParams[] = []) {
  await page.route('**/api/settings/ai/models?*', (route) => {
    const query = new URL(route.request().url()).searchParams;
    queries.push(query);
    const q = query.get('q')?.toLowerCase() ?? '';
    const where = query.get('where');
    const groups = picker.groups
      .map((group) => ({
        ...group,
        rows: group.rows.filter(
          (row) => (!q || row.name.toLowerCase().includes(q)) && (!where || row.where === where),
        ),
      }))
      .filter((group) => group.rows.length > 0);
    return route.fulfill({ json: { ...picker, groups } });
  });
  await page.route('**/api/settings/ai/samples', (route) =>
    route.fulfill({ json: aiGolden<SampleRecordingView[]>('samples') }),
  );
}

const mountPicker = (
  mount: Parameters<Parameters<typeof test>[2]>[0]['mount'],
  props: { mode?: 'task' | 'regenerate'; onPick?: (m: ModelRefView) => void } = {},
) =>
  mount(
    <ModelPicker
      task="summary"
      mode={props.mode ?? 'task'}
      onPick={props.onPick ?? (() => undefined)}
      onClose={() => undefined}
    />,
  );

test('Search_ShouldFilterRows', async ({ mount, page }) => {
  await serve(page);
  await mountPicker(mount);
  await expect(page.getByTestId(rowId(local.ref))).toBeVisible();
  await page.getByTestId('picker-search').fill('mistral');
  await expect(page.getByTestId(rowId(cloud.ref))).toBeVisible();
  await expect(page.getByTestId(rowId(local.ref))).toHaveCount(0);
});

test('LocalFilter_ShouldShowOnlyLocal', async ({ mount, page }) => {
  const queries: URLSearchParams[] = [];
  await serve(page, queries);
  await mountPicker(mount);
  await expect(page.getByTestId(rowId(cloud.ref))).toBeVisible();
  await page.getByTestId('picker-where-local').click();
  await expect(page.getByTestId(rowId(cloud.ref))).toHaveCount(0);
  await expect(page.getByTestId(rowId(local.ref))).toBeVisible();
  expect(queries.at(-1)?.get('where')).toBe('local');
});

test('Test_ShouldShowAnswerTokensAndCost', async ({ mount, page }) => {
  await serve(page);
  const result = aiGolden<ModelTestView>('test-result');
  let body: unknown;
  await page.route('**/api/settings/ai/models/test', (route) => {
    body = route.request().postDataJSON();
    return route.fulfill({ json: result });
  });
  await mountPicker(mount);
  await page.getByTestId(`picker-test-${local.ref.providerId}:${local.ref.modelId}`).click();
  await page.getByTestId('picker-run-test').click();
  await expect(page.getByTestId('picker-test-answered')).toHaveText(result.answeredLabel);
  await expect(page.getByTestId('picker-test-usage')).toHaveText(result.usageLabel);
  await expect(page.getByTestId('picker-test-result')).toContainText(result.sections[0].text);
  expect(body).toEqual({
    model: local.ref,
    task: 'summary',
    recordingId: aiGolden<SampleRecordingView[]>('samples')[0].id,
  });
});

test('Test_NoAnswer_ShouldShowS19AndStillAllowPick', async ({ mount, page }) => {
  await serve(page);
  await page.route('**/api/settings/ai/models/test', (route) =>
    route.fulfill({ status: 400, json: { error: 'No answer in 60 s', field: null } }),
  );
  const picked: ModelRefView[] = [];
  await mountPicker(mount, { onPick: (model) => picked.push(model) });
  await page.getByTestId(rowId(local.ref)).click();
  await page.getByTestId('picker-run-test').click();
  await expect(page.getByTestId('picker-test-failed')).toContainText('No answer in 60 s');
  await page.getByTestId('picker-use').click();
  expect(picked).toEqual([local.ref]);
});

test('Pick_ShouldCallOnPickWithTheRef', async ({ mount, page }) => {
  await serve(page);
  const picked: ModelRefView[] = [];
  await mountPicker(mount, { onPick: (model) => picked.push(model) });
  await page.getByTestId(rowId(cloud.ref)).click();
  await page.getByTestId('picker-use').click();
  expect(picked).toEqual([cloud.ref]);
});

test('RegenerateMode_ShouldHideTest', async ({ mount, page }) => {
  await serve(page);
  await mountPicker(mount, { mode: 'regenerate' });
  await page.getByTestId(rowId(local.ref)).click();
  await expect(page.getByTestId('picker-test-panel')).toHaveCount(0);
  await expect(
    page.getByTestId(`picker-test-${local.ref.providerId}:${local.ref.modelId}`),
  ).toHaveCount(0);
});
