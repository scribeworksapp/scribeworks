import { expect, test } from '@playwright/experimental-ct-react';
import type { ModelRefView, PickerView } from '../../../api/aiTypes';
import { aiGolden } from '../../../test-support/aiGolden';
import { ModelPicker } from './ModelPicker';

test('Placeholder_UseRow_ShouldCallOnPick', async ({ mount, page }) => {
  const picker = aiGolden<PickerView>('picker');
  const first = picker.groups[0].rows[0];
  await page.route('**/api/settings/ai/models*', (route) => route.fulfill({ json: picker }));
  const picked: ModelRefView[] = [];
  await mount(
    <ModelPicker
      task="summary"
      mode="task"
      onPick={(model) => picked.push(model)}
      onClose={() => undefined}
    />,
  );
  await expect(page.getByTestId('model-picker')).toBeVisible();
  await page.getByTestId(`picker-row-${first.ref.providerId}:${first.ref.modelId}`).click();
  await page.getByTestId('picker-use').click();
  expect(picked).toEqual([first.ref]);
});
