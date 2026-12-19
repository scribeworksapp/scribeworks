import { createElement } from 'react';
import type { Scenario } from '../scenario';
import { scenarios as voice, seedPage } from '../scr14/voice';

// The mock-up frames P14 and P14b (SCR-1133): the same screens as the SCR-14 scenarios, on the nav bar the mock-ups draw.
// The SCR-1630 frames P1, P2 and W8b (the paused notice) come from the phone's shared matching screens; compare them with
// design/scr-1630-shared-voice-matching/png/ (p1, p2, w8b).
export const names = [
  'p14-voice-profile-scr1133',
  'p14b-reading-a-part-scr1133',
  'p1-where-named-scr1630',
  'p2-signing-on-the-phone-scr1630',
  'w8b-paused-scr1630',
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

type SharedGolden = 'own' | 'paused';

const profile = () => import('../../src/screens/voice/VoiceProfileScreen');
let VoiceProfileScreen: Awaited<ReturnType<typeof profile>>['VoiceProfileScreen'];

// The voice profile screen on a ready page with the shared part of one golden.
async function seedShared(which: SharedGolden) {
  ({ VoiceProfileScreen } = await profile());
  const services = await seedPage('ready');
  const page = (
    which === 'own'
      ? await import('../../../contracts/voice-profiles/voice-profile-page-ready-shared-own.json')
      : await import('../../../contracts/voice-profiles/voice-profile-page-ready-shared-paused.json')
  ).default;
  services.voiceProfile!.pageResult = structuredClone(page) as never;
  return services;
}

// P2 as drawn: both boxes ticked and the name typed, so Sign is live.
async function tickAndSign(): Promise<void> {
  await press(byLabel("Everyone's recordings"));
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
}

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'p14-voice-profile-scr1133': voice['scr14-p5-voice-profile-made'],
  'p14b-reading-a-part-scr1133': voice['scr14-p3-read-part-2'],
  'p1-where-named-scr1630': {
    nav: { title: 'Your voice profile', back: true },
    Screen: () => createElement(VoiceProfileScreen),
    seed: () => seedShared('own'),
    fontScale13: true,
  },
  'p2-signing-on-the-phone-scr1630': {
    nav: { title: 'Your voice profile', back: true },
    Screen: () => createElement(VoiceProfileScreen),
    seed: () => seedShared('own'),
    after: tickAndSign,
    sheet: { ready: "Be named in your colleagues' recordings" },
  },
  'w8b-paused-scr1630': {
    nav: { title: 'Your voice profile', back: true },
    Screen: () => createElement(VoiceProfileScreen),
    seed: () => seedShared('paused'),
  },
};
