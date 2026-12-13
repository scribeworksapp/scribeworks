import type { Scenario } from '../scenario';
import { scenarios as home } from './home';
import { scenarios as kit } from './kit';
import { scenarios as recordDevice } from './record-device';
import { scenarios as recording } from './recording';
import { scenarios as settings } from './settings';
import { scenarios as settingsCounts } from './settings-counts';
import { scenarios as speakersShared } from './speakers-shared';
import { scenarios as statesHome } from './states-home';
import { scenarios as statesRecord } from './states-record';
import { scenarios as statesRecording } from './states-recording';
import { scenarios as statesSettings } from './states-settings';
import { scenarios as theme } from './theme';

// The stab-* scenarios of the stability sweeps (see ../stability.ts). They join the scenario table here and are never
// listed in screenNames, which would demand light and dark screenshot baselines for each.
export const scenarios: Record<string, Scenario> = {
  ...kit,
  ...theme,
  ...settings,
  ...settingsCounts,
  ...home,
  ...recording,
  ...speakersShared,
  ...recordDevice,
  ...statesSettings,
  ...statesHome,
  ...statesRecording,
  ...statesRecord,
};
