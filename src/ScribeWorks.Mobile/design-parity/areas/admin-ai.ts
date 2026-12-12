// screens.spec.ts imports the area files in plain Node, so the step loads lazily, in its own file.
import { createElement, lazy, Suspense } from 'react';
import type { Services } from '../../src/services/Services';
import type { Scenario } from '../scenario';

export const names = ['p10-ai-provider-admins', 'p10-ai-provider-refused'] as const;

const AdminAi = lazy(() => import('./adminAiScenario'));
const Screen = () => createElement(Suspense, { fallback: null }, createElement(AdminAi));

const frame = () => new Promise((resolve) => setTimeout(resolve, 60));

// The key typed and "Check key" pressed against a server that refuses it.
async function seedRefused(): Promise<Partial<Services>> {
  const { createFakeAdminSetupApi } = await import('../../src/core/admin/fakeAdminSetupApi');
  const adminSetup = createFakeAdminSetupApi();
  adminSetup.failWith('quickAiSetup', 'key_refused');
  return { adminSetup };
}

async function checkKey(): Promise<void> {
  await import('./adminAiScenario');
  await frame();
  const input = document.querySelector<HTMLInputElement>('input[aria-label="OpenRouter key"]');
  if (!input) return;
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  setValue.call(input, 'sk-or-v1-0000');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await frame();
  document.querySelector<HTMLElement>('[data-testid="wizard-primary"]')?.click();
  await frame();
  await frame();
}

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'p10-ai-provider-admins': {
    Screen,
    after: async () => {
      await import('./adminAiScenario');
      await frame();
    },
  },
  'p10-ai-provider-refused': { Screen, seed: seedRefused, after: checkKey },
};
