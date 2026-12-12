// One scenario per phone screen. Each task's scenarios live in its own file under areas/ (and scr861/, scr14/); this file
// only joins them. Seed helpers are in seeds.ts.
import { scenarios as lockstartButtonsAreaScenarios } from './areas/lockstart-buttons';
import { scenarios as navAreaScenarios } from './areas/nav';
import { scenarios as recFormsAreaScenarios } from './areas/rec-forms';
import { scenarios as recFrameAreaScenarios } from './areas/rec-frame';
import { scenarios as recMenusAreaScenarios } from './areas/rec-menus';
import { scenarios as recParityAreaScenarios } from './areas/rec-parity';
import { scenarios as recPlayerTabsAreaScenarios } from './areas/rec-player-tabs';
import { scenarios as recStatusAreaScenarios } from './areas/rec-status';
import { scenarios as recSummaryAreaScenarios } from './areas/rec-summary';
import { scenarios as recTranscriptAreaScenarios } from './areas/rec-transcript';
import { scenarios as recordAreaScenarios } from './areas/record';
import { scenarios as recorderAreaScenarios } from './areas/recorder';
import { scenarios as recordingsAreaScenarios } from './areas/recordings';
import { scenarios as settingsLowerAreaScenarios } from './areas/settings-lower';
import { scenarios as settingsParityAreaScenarios } from './areas/settings-parity';
import { scenarios as settingsTopAreaScenarios } from './areas/settings-top';
import { scenarios as sharedAreaScenarios } from './areas/shared';
import { scenarios as sourcesSigninAreaScenarios } from './areas/sources-signin';
import { scenarios as themeChromeAreaScenarios } from './areas/theme-chrome';
import { scenarios as themeControlsAreaScenarios } from './areas/theme-controls';
import { scenarios as themeFeedbackAreaScenarios } from './areas/theme-feedback';
import { scenarios as themeSheetsAreaScenarios } from './areas/theme-sheets';
import { scenarios as vocabularyAreaScenarios } from './areas/vocabulary';
import { scenarios as voiceAreaScenarios } from './areas/voice';
import { scenarios as voiceScenarios } from './scr14/voice';
import { scenarios as progressScenarios } from './scr861/progress';
import { scenarios as settingsScenarios } from './scr861/settings';
import { scenarios as speakersScenarios } from './scr861/speakers';
import type { Scenario } from './scenario';
import type { screenNames } from './screenNames';

export type { Scenario } from './scenario';

export const scenarios: Record<(typeof screenNames)[number], Scenario> = {
  ...lockstartButtonsAreaScenarios,
  ...navAreaScenarios,
  ...recFormsAreaScenarios,
  ...recFrameAreaScenarios,
  ...recMenusAreaScenarios,
  ...recParityAreaScenarios,
  ...recPlayerTabsAreaScenarios,
  ...recStatusAreaScenarios,
  ...recSummaryAreaScenarios,
  ...recTranscriptAreaScenarios,
  ...recordAreaScenarios,
  ...recorderAreaScenarios,
  ...recordingsAreaScenarios,
  ...settingsLowerAreaScenarios,
  ...settingsParityAreaScenarios,
  ...settingsTopAreaScenarios,
  ...sharedAreaScenarios,
  ...sourcesSigninAreaScenarios,
  ...themeChromeAreaScenarios,
  ...themeControlsAreaScenarios,
  ...themeFeedbackAreaScenarios,
  ...themeSheetsAreaScenarios,
  ...vocabularyAreaScenarios,
  ...voiceAreaScenarios,
  ...progressScenarios,
  ...speakersScenarios,
  ...settingsScenarios,
  ...voiceScenarios,
};
