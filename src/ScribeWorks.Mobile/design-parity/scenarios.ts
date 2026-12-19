// One scenario per phone screen. Each task's scenarios live in its own file under areas/ (and scr861/, scr14/); this file
// only joins them. Seed helpers are in seeds.ts.
import { scenarios as adminAiAreaScenarios } from './areas/admin-ai';
import { scenarios as adminJoinAreaScenarios } from './areas/admin-join';
import { scenarios as combinedAreaScenarios } from './areas/combined';
import { scenarios as settingsAboutAreaScenarios } from './areas/settings-about';
import { scenarios as settingsAccountAreaScenarios } from './areas/settings-account';
import { scenarios as settingsProcessingAreaScenarios } from './areas/settings-processing';
import { scenarios as settingsRecordingAreaScenarios } from './areas/settings-recording';
import { scenarios as settingsSearchAreaScenarios } from './areas/settings-search';
import { scenarios as setupCardAreaScenarios } from './areas/setup-card';
import { scenarios as setupCleanupAreaScenarios } from './areas/setup-cleanup';
import { scenarios as setupDoneAreaScenarios } from './areas/setup-done';
import { scenarios as setupLanguagesAreaScenarios } from './areas/setup-languages';
import { scenarios as setupPermissionsAreaScenarios } from './areas/setup-permissions';
import { scenarios as setupSpeakersAreaScenarios } from './areas/setup-speakers';
import { scenarios as setupVocabularyAreaScenarios } from './areas/setup-vocabulary';
import { scenarios as setupWelcomeAreaScenarios } from './areas/setup-welcome';
import { scenarios as setupWhenAreaScenarios } from './areas/setup-when';
import { scenarios as languagesAreaScenarios } from './areas/languages';
import { scenarios as recordLanguagesAreaScenarios } from './areas/record-languages';
import { scenarios as recLanguagesAreaScenarios } from './areas/rec-languages';
import { scenarios as recAgainAreaScenarios } from './areas/rec-again';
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
import { scenarios as sharedAreaScenarios } from './areas/shared';
import { scenarios as sourcesSigninAreaScenarios } from './areas/sources-signin';
import { scenarios as themeChromeAreaScenarios } from './areas/theme-chrome';
import { scenarios as themeControlsAreaScenarios } from './areas/theme-controls';
import { scenarios as themeFeedbackAreaScenarios } from './areas/theme-feedback';
import { scenarios as themeSheetsAreaScenarios } from './areas/theme-sheets';
import { scenarios as serverTranscriptionAreaScenarios } from './areas/server-transcription';
import { scenarios as vocabularyAreaScenarios } from './areas/vocabulary';
import { scenarios as voiceAreaScenarios } from './areas/voice';
import { scenarios as voiceSharedScenarios } from './areas/voice-shared';
import { scenarios as voiceScenarios } from './scr14/voice';
import { scenarios as progressScenarios } from './scr861/progress';
import { scenarios as settingsScenarios } from './scr861/settings';
import { scenarios as speakersScenarios } from './scr861/speakers';
import { scenarios as stabilityScenarios } from './stability/index';
import type { Scenario } from './scenario';
import { scenarios as pictureScenarios } from './pictures/index';
import type { screenNames } from './screenNames';

export type { Scenario } from './scenario';

// The stab-* sweep scenarios are in the table but never in screenNames (that would demand screenshot baselines).
type ScenarioTable = Record<(typeof screenNames)[number], Scenario> & Record<string, Scenario>;

export const scenarios: ScenarioTable = {
  ...lockstartButtonsAreaScenarios,
  ...languagesAreaScenarios,
  ...recordLanguagesAreaScenarios,
  ...recLanguagesAreaScenarios,
  ...recAgainAreaScenarios,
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
  ...adminAiAreaScenarios,
  ...adminJoinAreaScenarios,
  ...combinedAreaScenarios,
  ...settingsAboutAreaScenarios,
  ...settingsAccountAreaScenarios,
  ...settingsProcessingAreaScenarios,
  ...settingsRecordingAreaScenarios,
  ...settingsSearchAreaScenarios,
  ...setupCardAreaScenarios,
  ...setupCleanupAreaScenarios,
  ...setupDoneAreaScenarios,
  ...setupLanguagesAreaScenarios,
  ...setupPermissionsAreaScenarios,
  ...setupSpeakersAreaScenarios,
  ...setupVocabularyAreaScenarios,
  ...setupWelcomeAreaScenarios,
  ...setupWhenAreaScenarios,
  ...sharedAreaScenarios,
  ...sourcesSigninAreaScenarios,
  ...themeChromeAreaScenarios,
  ...themeControlsAreaScenarios,
  ...themeFeedbackAreaScenarios,
  ...themeSheetsAreaScenarios,
  ...serverTranscriptionAreaScenarios,
  ...vocabularyAreaScenarios,
  ...voiceAreaScenarios,
  ...voiceSharedScenarios,
  ...progressScenarios,
  ...speakersScenarios,
  ...settingsScenarios,
  ...voiceScenarios,
  ...stabilityScenarios,
  ...pictureScenarios,
};
