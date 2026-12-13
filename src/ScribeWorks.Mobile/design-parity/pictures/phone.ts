// The phone page pictures: sign-in, the Recordings list, a new recording, a finished one, its menu, Sources, and Settings. They draw the app's screens with the sample people from sample.ts. See README.md.
// The area files are read in plain Node, so the app's modules load lazily, inside `seed` and `after`.
import { harness } from '../harnessState';
import { scenario } from '../areas/lazy';
import type { Scenario } from '../scenario';

const recordingNav = { title: 'Weekly planning', back: true };

// Alex signed in, with the five sample recordings.
const seedHome = () => async () => {
  const sample = await import('./sample');
  return { ...(await sample.seedRecordings()), ...sample.seedSession() };
};

// The finished "Weekly planning" recording, on the tab the page opens on.
const seedFinished = () => async () => (await import('./sample')).seedWeeklyPlanning();

// The menu offers Copy summary and Share summary once the card has text to copy, which the sample card leaves out.
const seedFinishedWithCopyText = () => async () => {
  const services = await (await import('./sample')).seedWeeklyPlanning();
  const summaries = (services.api as unknown as { summaries: Map<string, { overview: string }> })
    .summaries;
  const card = summaries.get('server-1')!;
  summaries.set('server-1', { ...card, copyText: card.overview } as typeof card);
  return services;
};

// The Transcript tab before clean-up: on a cleaned-up recording the Clean and Raw switch covers the tab's label.
const seedUncleaned = () => async () =>
  (await import('./sample')).seedWeeklyPlanning({ clean: false });

// Taps a tab of the recording page by its label.
const openTab = (label: string) => () => async () => {
  await new Promise((resolve) => setTimeout(resolve, 150));
  const tab = [...document.querySelectorAll<HTMLElement>('[role="tab"], [role="button"]')].find(
    (el) => el.textContent?.trim() === label,
  );
  tab?.click();
  await new Promise((resolve) => setTimeout(resolve, 150));
};

export const scenarios: Record<string, Scenario> = {
  // The server address typed in, so the button is at full strength.
  'pic-phone-sign-in': scenario({
    screen: (s) => s.SignInScreen,
    after: (s) => s.typeServer,
    nav: { title: 'Sign in' },
  }),
  'pic-phone-recordings': scenario({
    screen: (s) => s.recordingsAt1048,
    seed: seedHome,
    tabBar: 'recordings',
  }),
  // The Record screen while recording, with English and Thai on and Japanese off.
  'pic-phone-new-recording': scenario({
    screen: (s) => s.RecordScreen,
    seed: (s) => async () => ({
      ...(await s.seedRecord(true)()),
      ...(await s.seedLanguages(
        [
          { code: 'en', on: true },
          { code: 'th', on: true },
          { code: 'ja', on: false },
        ],
        'whisper-small',
      )),
    }),
    after: (s) => () => s.driveMeter(767000),
    nav: { title: 'New recording', back: true },
  }),
  'pic-phone-recording': scenario({
    screen: (s) => s.recordingAt1048,
    seed: seedFinished,
    nav: recordingNav,
  }),
  'pic-phone-transcript': scenario({
    screen: (s) => s.recordingAt1048,
    seed: seedUncleaned,
    after: openTab('Transcript'),
    nav: recordingNav,
  }),
  'pic-phone-menu': scenario({
    screen: (s) => s.recordingAt1048,
    seed: seedFinishedWithCopyText,
    after: (s) => s.openMenu,
    nav: recordingNav,
    sheet: { ready: 'Delete recording' },
  }),
  // The Sources tab with a Bluetooth voice recorder connected.
  'pic-phone-sources': scenario({
    screen: (s) => s.SourcesScreen,
    seed: (s) => async () => ({
      ...(await s.seedPairedDevice()),
      ...(await (await import('./sample')).seedSession()),
    }),
    tabBar: 'sources',
  }),
  // A voice note shared in from another app, ready to be named and added.
  'pic-phone-shared-in': scenario({
    screen: (s) => s.SharedScreen,
    seed: () => async () => {
      const path = 'file:///shared/delivery-times.m4a';
      harness.shared = { files: [{ path, fileName: 'Delivery times.m4a', mimeType: 'audio/mp4' }] };
      harness.sharedFrom = { packageName: 'example.voicememos', appLabel: 'Voice Memos' };
      harness.sharedAudio = { [path]: { durationMs: 125000 } };
      return (await import('./sample')).seedSession();
    },
    nav: { title: 'Add to ScribeWorks', back: true },
  }),
  'pic-phone-settings': scenario({
    screen: (s) => s.SettingsScreen,
    seed: () => async () => (await import('./sample')).seedSession(),
    tabBar: 'settings',
  }),
};
