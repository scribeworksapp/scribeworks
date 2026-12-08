import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import type { AiSettingsView, PickerView } from '../../../api/aiTypes';
import { aiGolden } from '../../../test-support/aiGolden';
import { AiSettingsSection } from './AiSettingsSection';

const SETTINGS = '**/api/settings/ai';

async function serve(page: Page, golden: string) {
  const view = aiGolden<AiSettingsView>(golden);
  await page.route(SETTINGS, (route) => route.fulfill({ json: view }));
  await page.route('**/api/settings/ai/models*', (route) =>
    route.fulfill({ json: aiGolden<PickerView>('picker') }),
  );
  return view;
}

function firstRowTestId(): string {
  const ref = aiGolden<PickerView>('picker').groups[0].rows[0].ref;
  return `picker-row-${ref.providerId}:${ref.modelId}`;
}

test('Admin_ShouldShowProvidersTasksAndPrivacyNote', async ({ mount, page }) => {
  const view = await serve(page, 'settings-admin');
  await mount(<AiSettingsSection />);
  await expect(page.getByTestId('ai-privacy-note')).toContainText('Audio never goes to an LLM');
  await expect(page.getByTestId('ai-providers').getByRole('row')).toHaveCount(
    view.providers.length + 1,
  );
  await expect(page.getByTestId('ai-task-cleanup')).toContainText('qwen3:14b');
  await expect(page.getByTestId('ai-task-cleanup')).toContainText('Local');
  await expect(page.getByTestId('ai-add-provider')).toBeVisible();
  await expect(page.getByTestId('ai-privacy-switch')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText(/own keys/i)).toHaveCount(0);
});

test('Member_ShouldBeReadOnly', async ({ mount, page }) => {
  await serve(page, 'settings-member');
  await mount(<AiSettingsSection />);
  await expect(page.getByText('Only an admin can change these.')).toBeVisible();
  await expect(page.getByTestId('ai-tasks')).toContainText('Claude Haiku 5.5');
  await expect(page.getByTestId('ai-add-provider')).toHaveCount(0);
  await expect(page.getByTestId('ai-privacy-switch')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Change|Set/ })).toHaveCount(0);
});

test('SetFallback_WhenLeavesNetwork_ShouldShowTheReason', async ({ mount, page }) => {
  await serve(page, 'settings-admin');
  await page.route('**/api/settings/ai/tasks/cleanup', (route) =>
    route.fulfill({ status: 400, json: { error: 'fallback_leaves_network' } }),
  );
  await mount(<AiSettingsSection />);
  await page.getByTestId('ai-task-cleanup-fallback').click();
  await page.getByTestId(firstRowTestId()).click();
  await page.getByTestId('picker-use').click();
  await expect(page.getByTestId('ai-error')).toContainText('only fall back to another local model');
});

test('SetModel_ShouldPutTheTask', async ({ mount, page }) => {
  const view = await serve(page, 'settings-admin');
  const ref = aiGolden<PickerView>('picker').groups[0].rows[0].ref;
  let body: { model: unknown; fallback: unknown } | null = null;
  await page.route('**/api/settings/ai/tasks/summary', (route) => {
    body = route.request().postDataJSON();
    return route.fulfill({ json: view });
  });
  await mount(<AiSettingsSection />);
  await page.getByTestId('ai-task-summary-model').click();
  await page.getByTestId(firstRowTestId()).click();
  await page.getByTestId('picker-use').click();
  await expect.poll(() => body?.model).toEqual(ref);
  await expect(page.getByTestId('model-picker')).toHaveCount(0);
});

test('PrivacySwitch_ShouldPut', async ({ mount, page }) => {
  const view = await serve(page, 'settings-admin');
  let body: unknown = null;
  await page.route('**/api/settings/ai/privacy', (route) => {
    body = route.request().postDataJSON();
    return route.fulfill({ json: { ...view, denyDataCollection: false } });
  });
  await mount(<AiSettingsSection />);
  await page.getByTestId('ai-privacy-switch').click();
  await expect.poll(() => body).toEqual({ denyDataCollection: false });
  await expect(page.getByTestId('ai-privacy-switch')).toHaveAttribute('aria-checked', 'false');
});

test('NotSetUp_ShouldShowS17', async ({ mount, page }) => {
  const view = await serve(page, 'settings-not-set-up');
  await mount(<AiSettingsSection />);
  await expect(page.getByTestId('ai-not-set-up')).toContainText(view.notSetUpNote ?? '');
  await expect(page.getByTestId('ai-add-provider')).toBeVisible();
});

test('Remove_WhenInUse_ShouldSayWhy', async ({ mount, page }) => {
  const view = await serve(page, 'settings-admin');
  const id = view.providers[0].id;
  await page.route(`**/api/settings/ai/providers/${id}`, (route) =>
    route.fulfill({ status: 409, json: { error: 'provider_in_use' } }),
  );
  await mount(<AiSettingsSection />);
  await page.getByTestId(`ai-provider-${id}`).getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByTestId('ai-error')).toContainText('still used by a task');
});

test('ProviderUnreachable_ShouldShowS9', async ({ mount, page }) => {
  const view = aiGolden<AiSettingsView>('settings-admin');
  view.providers[2] = {
    ...view.providers[2],
    status: 'unreachable',
    statusLabel: 'Unreachable',
    statusSince: 'Since 08:12',
  };
  await page.route(SETTINGS, (route) => route.fulfill({ json: view }));
  await mount(<AiSettingsSection />);
  await expect(page.getByTestId('ai-provider-notices')).toContainText(
    'Office GPU is unreachable · Since 08:12',
  );
  await expect(page.getByTestId('ai-provider-notices')).toContainText(
    'never falls back to the cloud',
  );
});
