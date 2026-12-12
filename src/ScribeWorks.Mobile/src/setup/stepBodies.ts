import type { ComponentType } from 'react';
import type { StepId } from '../core/setup/types';
import { WelcomeStep } from './steps/WelcomeStep';
import { LanguagesStep } from './steps/LanguagesStep';
import { SpeechModelStep } from './steps/SpeechModelStep';
import { PermissionsStep } from './steps/PermissionsStep';
import { UploadStep } from './steps/UploadStep';
import { AiProviderStep } from './steps/AiProviderStep';
import { WhoCanJoinStep } from './steps/WhoCanJoinStep';
import { DoneStep } from './steps/DoneStep';
import { CleanupStep } from './steps/CleanupStep';
import { SpeakersStep } from './steps/SpeakersStep';
import { VocabularyStep } from './steps/VocabularyStep';
import { QuickStartStep } from './steps/QuickStartStep';
import { WhenItRunsStep } from './steps/WhenItRunsStep';
import type { StepBodyProps } from './stepTypes';

// One body per step; each draws its own WizardFrame (K4).
export const stepBodies: Record<StepId, ComponentType<StepBodyProps>> = {
  welcome: WelcomeStep,
  languages: LanguagesStep,
  'speech-model': SpeechModelStep,
  permissions: PermissionsStep,
  upload: UploadStep,
  'ai-provider': AiProviderStep,
  'who-can-join': WhoCanJoinStep,
  done: DoneStep,
  cleanup: CleanupStep,
  speakers: SpeakersStep,
  vocabulary: VocabularyStep,
  'quick-start': QuickStartStep,
  'when-it-runs': WhenItRunsStep,
};

export type { StepBodyProps } from './stepTypes';
