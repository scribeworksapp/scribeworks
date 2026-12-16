import { createElement, lazy, Suspense } from 'react';
import { scenario } from './lazy';
import type { Scenario } from '../scenario';

// Every screen that draws sections of more than one wave-1 task (G1, and the groups that combine two tasks' sections).
export const names = [
  'p6-settings-first-screen',
  'p6-settings',
  's2-option-sheet',
  'p10-settings-cleanup',
  'p15-settings-proxy',
  'g2-languages-group',
  'g3-processing-group',
  'g4-searching-lock',
  'g-recording-member',
  'g-recording-admin',
  'g-cleanup-admin',
  'g-account-member',
  'g-account-admin',
  'p9-closing-setup-early',
] as const;

// Loaded only when the scenario renders: screens.spec.ts imports this file in plain Node, where the app can't load.
const SetupScreen = lazy(async () => ({
  default: (await import('../../src/screens/setup/SetupScreen')).SetupScreen,
}));
const Wizard = () => createElement(Suspense, { fallback: null }, createElement(SetupScreen));

// A member's server refuses the admin routes, so the Clean-up group shows the read-only AI rows, not the setup form.
async function memberAdminSetup() {
  const [{ createFakeAdminSetupApi }, { ApiFailure }] = await Promise.all([
    import('../../src/core/admin/fakeAdminSetupApi'),
    import('../../src/core/upload/RecordingsApi'),
  ]);
  const adminSetup = createFakeAdminSetupApi();
  adminSetup.failWith('setup', new ApiFailure('client', 403));
  return { adminSetup };
}

// The signed-in seed, as a member or as an admin. An admin's server answers the admin routes the sections read.
const seedAs = (isAdmin: boolean) => async () => {
  const [
    s,
    { createFakeSessionStore },
    { createFakeAuthHeaderSource },
    { createFakeAccountApi },
    { createFakeAdminSetupApi },
    { ApiFailure },
  ] = await Promise.all([
    import('../seeds'),
    import('../../src/core/session/fakeSessionStore'),
    import('../../src/auth/fakeAuthHeaderSource'),
    import('../../src/core/account/fakeAccountApi'),
    import('../../src/core/admin/fakeAdminSetupApi'),
    import('../../src/core/upload/RecordingsApi'),
  ]);
  const base = await s.seedSignedIn();
  const session = createFakeSessionStore({
    ...base.session!.get()!,
    me: { ...base.session!.get()!.me, name: 'Priya Shah', email: 'priya@example.com', isAdmin },
  });
  const answers: Record<string, unknown> = {
    '/auth/options': { mode: 'google' },
    '/auth/device-sessions': {
      devices: [{ current: true, deviceName: 'Pixel 8', signedInLabel: '5 Dec' }],
    },
  };
  window.fetch = async (input) => {
    const path = new URL(String(input)).pathname;
    const body = Object.entries(answers).find(([suffix]) => path.endsWith(suffix))?.[1];
    return new Response(JSON.stringify(body ?? {}), { status: body ? 200 : 404 });
  };
  const adminSetup = createFakeAdminSetupApi({
    signUp: {
      mode: 'approval',
      allowedDomains: ['example.com'],
      modeLocked: false,
      domainsLocked: false,
    },
  });
  // The server refuses a member the admin routes, so no section offers a member the setup forms.
  if (!isAdmin) adminSetup.failWith('setup', new ApiFailure('client', 403));
  // The account client reads the session it is given, so it is built over this one, not the base set's signed-out one.
  const authHeaders = createFakeAuthHeaderSource(session);
  return { session, authHeaders, account: createFakeAccountApi(session, authHeaders), adminSetup };
};

const group = (id: string, title: string, admin: boolean): Scenario =>
  scenario({
    screen: (s) => s.GroupScreen,
    params: { group: id },
    seed: () => seedAs(admin),
    nav: { title, back: true },
  });

// Types into the Settings search field, as a person would.
const typeSearch = (text: string) => () => async () => {
  await new Promise((resolve) => setTimeout(resolve, 150));
  const input = document.querySelector<HTMLInputElement>('input[aria-label="Search settings"]');
  if (!input) return;
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  setValue.call(input, text);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 400));
};

export const scenarios: Record<(typeof names)[number], Scenario> = {
  // G1: the account card and the group list. The tab bar and font scale 1.3 are shot too.
  'p6-settings-first-screen': scenario({
    screen: (s) => s.SettingsScreen,
    seed: (s) => s.seedSignedIn,
    tabBar: 'settings',
    fontScale13: true,
  }),
  'p6-settings': scenario({ screen: (s) => s.SettingsScreen, seed: (s) => s.seedSignedIn }),
  // S2: the Model options open, in Languages & transcription. The harness stub has no portal: it draws a sheet inside the
  // section that mounts it, so the rows after it paint over it. On the device the sheet is portalled to the screen, so the
  // scenario lifts the stub's backdrop to a fixed layer over the whole page to draw what the device draws. It waits for the
  // sheet's content first: BottomSheet presents it in an effect, so the backdrop does not exist until React has committed.
  's2-option-sheet': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'languages' },
    seed: (s) => s.seedSignedIn,
    nav: { title: 'Languages & transcription', back: true },
    sheet: {
      open: async (page) => {
        await page.getByRole('button', { name: /^Whisper small,/ }).click();
        await page.getByText('Parakeet TDT 0.6B', { exact: true }).waitFor();
        await page.evaluate(() => {
          for (const el of document.querySelectorAll<HTMLElement>('*')) {
            if (getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0.4)') {
              el.style.position = 'fixed';
              el.style.zIndex = '100';
            }
          }
        });
      },
      ready: 'Parakeet TDT 0.6B',
    },
  }),
  // SCR-10 P10: Clean-up & summaries with the vocabulary seeded.
  'p10-settings-cleanup': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'cleanup' },
    seed: (s) => async () => ({
      ...(await s.seedSignedInWithVocabulary()),
      ...(await memberAdminSetup()),
    }),
    after: (s) => s.scrollToCleanup,
    nav: { title: 'Clean-up & summaries', back: true },
  }),
  // SCR-8 P15 and P13, and SCR-806 P15: Account & server behind a sign-in proxy. The account section reads the sign-in
  // method and this phone's row with fetch.
  'p15-settings-proxy': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'account' },
    seed: (s) => s.seedSettingsProxy,
    nav: { title: 'Account & server', back: true },
  }),
  // G2: a group opened (Languages & transcription), at font scale 1.3 too.
  'g2-languages-group': {
    ...scenario({
      screen: (sd) => sd.GroupScreen,
      params: { group: 'languages' },
      seed: (sd) => sd.seedSignedIn,
      nav: { title: 'Languages & transcription', back: true },
    }),
    fontScale13: true,
  },
  // G3: Processing & upload from the top.
  'g3-processing-group': group('processing', 'Processing & upload', false),
  // G4: searching Settings for "lock". Its third result is the locked-sync switch, in Processing & upload.
  'g4-searching-lock': scenario({
    screen: (sd) => sd.SettingsScreen,
    seed: (sd) => sd.seedSignedIn,
    after: typeSearch('lock'),
    tabBar: 'settings',
  }),
  // The groups that draw sections of more than one task, as a member and as an admin.
  'g-recording-member': group('recording', 'Recording', false),
  'g-recording-admin': group('recording', 'Recording', true),
  'g-cleanup-admin': group('cleanup', 'Clean-up & summaries', true),
  'g-account-member': group('account', 'Account & server', false),
  'g-account-admin': group('account', 'Account & server', true),
  // P9: the wizard's close sheet over the Permissions step (4 of 6). It drives the real wizard to step 4 and presses the
  // cross; like s2-option-sheet it waits for the sheet's text before lifting the backdrop over the page.
  'p9-closing-setup-early': {
    Screen: Wizard,
    params: { step: 'welcome', mode: 'first' },
    seed: async () => (await import('../seeds')).seedSignedIn(),
    sheet: {
      open: async (page) => {
        for (let i = 0; i < 3; i++) {
          await page.getByTestId('wizard-primary').click();
          await page.getByText(`${i + 2} of 6`, { exact: true }).waitFor();
        }
        await page.getByTestId('wizard-close').click();
        await page.getByText('Stop setting up?', { exact: true }).waitFor();
        await page.evaluate(() => {
          for (const el of document.querySelectorAll<HTMLElement>('*')) {
            if (getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0.4)') {
              el.style.position = 'fixed';
              el.style.zIndex = '100';
            }
          }
        });
      },
      ready: 'Stop setting up?',
    },
  },
};
