import { expect, test } from '@playwright/experimental-ct-react';
import type { RecordingAiView } from '../../../api/aiTypes';
import { aiGolden } from '../../../test-support/aiGolden';
import { RegenerateModelMenu } from './RegenerateModelMenu';

const aiUrl = '**/api/recordings/*/ai';
const admin = aiGolden<RecordingAiView>('recording-ai');
const member = aiGolden<RecordingAiView>('recording-ai-fallback-split');
const optionId = (o: RecordingAiView['regenerate']['options'][number]) =>
  `regenerate-option-${o.model.providerId}:${o.model.modelId}`;

test('ShouldListOptionsWithCost', async ({ mount, page }) => {
  await page.route(aiUrl, (route) => route.fulfill({ json: admin }));
  await mount(<RegenerateModelMenu recordingId="r1" onRegenerate={() => undefined} />);
  const [first, second] = admin.regenerate.options;
  await expect(page.getByTestId(optionId(first))).toContainText(first.label);
  await expect(page.getByTestId(optionId(first))).toContainText('≈ $0.016');
  await expect(page.getByTestId(optionId(second))).toContainText('Office GPU · Local · free');
  await expect(page.getByTestId('regenerate-pick')).toContainText('Pick another model…');
});

test('Member_ShouldNotOfferThePicker', async ({ mount, page }) => {
  await page.route(aiUrl, (route) => route.fulfill({ json: member }));
  await mount(<RegenerateModelMenu recordingId="r1" onRegenerate={() => undefined} />);
  await expect(page.getByTestId(optionId(member.regenerate.options[0]))).toBeVisible();
  await expect(page.getByTestId('regenerate-pick')).toHaveCount(0);
});

test('Option_ShouldCallOnRegenerateWithTheModel', async ({ mount, page }) => {
  await page.route(aiUrl, (route) => route.fulfill({ json: admin }));
  const chosen: unknown[] = [];
  await mount(
    <RegenerateModelMenu recordingId="r1" onRegenerate={(model) => chosen.push(model)} />,
  );
  const option = admin.regenerate.options[1];
  await page.getByTestId(optionId(option)).click();
  expect(chosen).toEqual([option.model]);
});

test('Pick_ShouldOpenThePickerInRegenerateMode', async ({ mount, page }) => {
  await page.route(aiUrl, (route) => route.fulfill({ json: admin }));
  await page.route('**/api/settings/ai/models*', (route) =>
    route.fulfill({ json: aiGolden('picker') }),
  );
  await mount(<RegenerateModelMenu recordingId="r1" onRegenerate={() => undefined} />);
  await page.getByTestId('regenerate-pick').click();
  await expect(page.getByTestId('model-picker')).toBeVisible();
});
