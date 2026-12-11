import { names as voiceNames } from './scr14/voice';
import { names as progressNames } from './scr861/progress';
import { names as settingsNames } from './scr861/settings';
import { names as speakersNames } from './scr861/speakers';
import { names as lockstartButtonsAreaNames } from './areas/lockstart-buttons';
import { names as navAreaNames } from './areas/nav';
import { names as recFormsAreaNames } from './areas/rec-forms';
import { names as recFrameAreaNames } from './areas/rec-frame';
import { names as recMenusAreaNames } from './areas/rec-menus';
import { names as recParityAreaNames } from './areas/rec-parity';
import { names as recPlayerTabsAreaNames } from './areas/rec-player-tabs';
import { names as recStatusAreaNames } from './areas/rec-status';
import { names as recSummaryAreaNames } from './areas/rec-summary';
import { names as recTranscriptAreaNames } from './areas/rec-transcript';
import { names as recordAreaNames } from './areas/record';
import { names as recorderAreaNames } from './areas/recorder';
import { names as recordingsAreaNames } from './areas/recordings';
import { names as settingsLowerAreaNames } from './areas/settings-lower';
import { names as settingsParityAreaNames } from './areas/settings-parity';
import { names as settingsTopAreaNames } from './areas/settings-top';
import { names as sharedAreaNames } from './areas/shared';
import { names as sourcesSigninAreaNames } from './areas/sources-signin';
import { names as themeChromeAreaNames } from './areas/theme-chrome';
import { names as themeControlsAreaNames } from './areas/theme-controls';
import { names as themeFeedbackAreaNames } from './areas/theme-feedback';
import { names as themeSheetsAreaNames } from './areas/theme-sheets';
import { names as vocabularyAreaNames } from './areas/vocabulary';
import { names as voiceAreaNames } from './areas/voice';

// The screens with a baseline. Each task's names live in its own file under areas/ (and scr861/, scr14/); this file only
// joins them, and scenarios.ts joins the scenarios. Adding a screen is a name and a scenario in the owner's area file.
export const screenNames = [
  ...lockstartButtonsAreaNames,
  ...navAreaNames,
  ...recFormsAreaNames,
  ...recFrameAreaNames,
  ...recMenusAreaNames,
  ...recParityAreaNames,
  ...recPlayerTabsAreaNames,
  ...recStatusAreaNames,
  ...recSummaryAreaNames,
  ...recTranscriptAreaNames,
  ...recordAreaNames,
  ...recorderAreaNames,
  ...recordingsAreaNames,
  ...settingsLowerAreaNames,
  ...settingsParityAreaNames,
  ...settingsTopAreaNames,
  ...sharedAreaNames,
  ...sourcesSigninAreaNames,
  ...themeChromeAreaNames,
  ...themeControlsAreaNames,
  ...themeFeedbackAreaNames,
  ...themeSheetsAreaNames,
  ...vocabularyAreaNames,
  ...voiceAreaNames,
  // SCR-861: each parity task owns one file under scr861/.
  ...progressNames,
  ...speakersNames,
  ...settingsNames,
  // SCR-14 voice profile (SCR-1027): one file under scr14/.
  ...voiceNames,
] as const;

// SCR-9's two screens: their test titles, compared with design/scr-9-webhooks/png/p10-* and p11-*.
export const webhookTitles: Record<string, string> = {
  'p10-settings-with-webhooks': 'parity: P10 settings with webhooks',
  'p11-keep-one-recording-out': 'parity: P11 keep one recording out',
};
