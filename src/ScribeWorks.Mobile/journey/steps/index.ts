import type { Step } from '../Step';
import { accountStep } from './account';
import { liveConnectsStep, liveHeardStep } from './live';
import { meStep } from './me';
import { readBackStep } from './readBack';
import { awkwardTextStep, overlappingSpeakersStep } from './recordings';
import { aiStep, cleanupSettingsStep, cleanupStep, summaryStep } from './settings';
import { signInStep } from './signIn';
import {
  nameSpeakerStep,
  phoneSpeakersAgainStep,
  replaceTranscriptStep,
  speakerNamesStep,
  speakersUploadStep,
} from './speakers';
import { uploadAgainStep, uploadStep } from './upload';
import {
  vocabularyAddStep,
  vocabularyAffectedStep,
  vocabularyListStep,
  vocabularyUpdateStep,
} from './vocabulary';
import { agentsStep, sharedVoiceStep, signOutStep, voiceProfileStep, webhooksStep } from './voice';

// The journey, in order. Every step runs even when an earlier one failed.
export const steps: readonly Step[] = [
  signInStep,
  meStep,
  accountStep,
  liveConnectsStep,
  uploadStep,
  uploadAgainStep,
  readBackStep,
  liveHeardStep,
  overlappingSpeakersStep,
  awkwardTextStep,
  speakersUploadStep,
  phoneSpeakersAgainStep,
  nameSpeakerStep,
  speakerNamesStep,
  replaceTranscriptStep,
  vocabularyAddStep,
  vocabularyListStep,
  vocabularyUpdateStep,
  vocabularyAffectedStep,
  cleanupSettingsStep,
  summaryStep,
  cleanupStep,
  aiStep,
  voiceProfileStep,
  sharedVoiceStep,
  agentsStep,
  webhooksStep,
  signOutStep,
];
