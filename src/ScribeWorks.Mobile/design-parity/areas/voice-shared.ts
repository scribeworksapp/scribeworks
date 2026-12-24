import { createElement } from 'react';
import type { Scenario } from '../scenario';
import { seedPage } from '../scr14/voice';

// W5's two choices in the phone's consent sheet (SCR-1665). The mock-up is the web dialog; compare these with
// design/scr-1630-shared-voice-matching/png/ (w5-someone-with-no-profile-yet, w5-...-everyone-s-recordings).
export const names = [
  'w5-consent-own-choice-scr1630',
  'w5-consent-everyone-top-scr1630',
  'w5-consent-everyone-ticks-scr1630',
] as const;

const frame = (ms = 100) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(find: () => HTMLElement | null): Promise<HTMLElement> {
  for (let i = 0; i < 60; i++) {
    const found = find();
    if (found) return found;
    await frame(50);
  }
  throw new Error('the harness never reached the element it waits for');
}

const byLabel = (label: string) => () =>
  document.querySelector<HTMLElement>(`[aria-label="${label}"]`);

async function press(find: () => HTMLElement | null): Promise<void> {
  (await until(find)).click();
  await frame();
}

const profile = () => import('../../src/screens/voice/VoiceProfileScreen');
let VoiceProfileScreen: Awaited<ReturnType<typeof profile>>['VoiceProfileScreen'];

// The voice profile screen for someone with no profile yet, on the page that offers the choice.
async function seed() {
  ({ VoiceProfileScreen } = await profile());
  const services = await seedPage('none');
  const page = (
    await import('../../../contracts/voice-profiles/voice-profile-page-none-shared.json')
  ).default;
  services.voiceProfile!.pageResult = structuredClone(page) as never;
  return services;
}

// The harness's sheet has no height limit, so a long one runs off the top of the phone. This gives its scroller the limit
// the app's sheet has (90% of the screen less the handle) and scrolls it to its top or its end.
async function limitSheet(end: boolean): Promise<void> {
  const title = await until(
    () =>
      Array.from(document.querySelectorAll<HTMLElement>('[role="heading"]')).find(
        (e) => e.textContent === 'Create your voice profile',
      ) ?? null,
  );
  let scroller: HTMLElement | null = title;
  while (scroller && !['auto', 'scroll'].includes(getComputedStyle(scroller).overflowY)) {
    scroller = scroller.parentElement;
  }
  if (!scroller) throw new Error('the sheet has no scroller');
  scroller.style.maxHeight = `${Math.round(892 * 0.9) - 30}px`;
  await frame();
  scroller.scrollTop = end ? scroller.scrollHeight : 0;
  await frame();
}

const openSheet = () => press(byLabel('Create my voice profile'));

async function ownChoice(): Promise<void> {
  await openSheet();
  await limitSheet(false);
}

async function everyoneTop(): Promise<void> {
  await openSheet();
  await press(byLabel("Everyone's recordings on this server"));
  await limitSheet(false);
}

// Everyone's recordings as it looks when it can be signed: three boxes ticked and the name typed.
async function everyoneTicks(): Promise<void> {
  await openSheet();
  await press(byLabel("Everyone's recordings on this server"));
  await press(byLabel('I agree to ScribeWorks making and keeping my voice print as described'));
  await press(byLabel('I agree to being named in recordings made by anyone on this server'));
  await press(
    byLabel(
      "I live and work outside the EU or EEA, the UK, Switzerland, Illinois, Texas, Washington or Colorado, and I'll go back to My recordings only if that changes",
    ),
  );
  const input = (await until(byLabel('Type your full name to sign'))) as HTMLInputElement;
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  set.call(input, 'Lena Fischer');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await frame();
  await limitSheet(true);
}

const scenario = (after: () => Promise<void>): Scenario => ({
  Screen: () => createElement(VoiceProfileScreen),
  seed,
  after,
  sheet: { ready: 'Create your voice profile' },
});

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'w5-consent-own-choice-scr1630': scenario(ownChoice),
  'w5-consent-everyone-top-scr1630': scenario(everyoneTop),
  'w5-consent-everyone-ticks-scr1630': scenario(everyoneTicks),
};
