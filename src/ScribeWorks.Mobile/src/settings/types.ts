import type { ComponentType } from 'react';

// The Settings model (K1): groups hold sections, a section holds rows, and a wizard step draws one section.

export type SettingsGroupId =
  | 'languages'
  | 'speakers'
  | 'cleanup'
  | 'recording'
  | 'processing'
  | 'connections'
  | 'account'
  | 'about';

export type SettingsSectionId =
  | 'languages'
  | 'server-transcription'
  | 'speech-model'
  | 'vocabulary'
  | 'speakers'
  | 'cleanup'
  | 'ai-server'
  | 'permissions'
  | 'recording-start'
  | 'when-it-runs'
  | 'upload-storage'
  | 'agents'
  | 'webhooks'
  | 'account'
  | 'who-can-join'
  | 'setup'
  | 'help'
  | 'about-app';

// What a section that takes over the wizard frame's button asks it to show.
export interface WizardPrimary {
  label: string;
  onPress(): void;
  busy?: boolean;
  disabled?: boolean;
}

// Passed to a section when a wizard step draws it. `setPrimary(null)` hands the button back to the step.
export interface StepContext {
  mode: 'first' | 'again' | 'single';
  next(): void;
  setPrimary(primary: WizardPrimary | null): void;
}

// Settings draws a section with no `step`; a wizard step passes one.
export type SectionProps = { step?: StepContext };

export interface SearchEntry {
  rowId: string;
  title: string;
  description?: string;
  keywords?: readonly string[];
  // Switch rows: search draws the row itself so the switch works in the results. Without it, a result opens the
  // group scrolled to `rowId`.
  Row?: ComponentType;
}

export interface SectionModule {
  Component: ComponentType<SectionProps>;
  search: readonly SearchEntry[];
  // Hides the section. Called once per section on every render, so the hook count never changes.
  useVisible?: () => boolean;
}

// The root testID of a section that has no older id: `section-settings-<id>`.
export function sectionTestId(id: SettingsSectionId): string {
  return `section-settings-${id}`;
}
