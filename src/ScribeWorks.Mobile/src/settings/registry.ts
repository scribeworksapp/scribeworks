import { useMemo } from 'react';
import type { IconName } from '../theme';
import { section as account } from '../screens/settings/sections/AccountSection';
import { section as aboutApp } from '../screens/settings/sections/AboutAppSection';
import { section as agents } from '../screens/settings/sections/AgentsSection';
import { section as aiServer } from '../screens/settings/sections/AiServerSection';
import { section as cleanup } from '../screens/settings/sections/CleanupSection';
import { section as help } from '../screens/settings/sections/HelpSection';
import { section as languages } from '../screens/settings/sections/LanguagesSection';
import { section as permissions } from '../screens/settings/sections/PermissionsSection';
import { section as recordingStart } from '../screens/settings/sections/RecordingStartSection';
import { section as setup } from '../screens/settings/sections/SetupSection';
import { section as serverTranscription } from '../screens/settings/sections/ServerTranscriptionSection';
import { section as speakers } from '../screens/settings/sections/SpeakersSection';
import { section as speechModel } from '../screens/settings/sections/SpeechModelSection';
import { section as uploadStorage } from '../screens/settings/sections/UploadStorageSection';
import { section as vocabulary } from '../screens/settings/sections/VocabularySection';
import { section as webhooks } from '../screens/settings/sections/WebhooksSection';
import { section as whenItRuns } from '../screens/settings/sections/WhenItRunsSection';
import { section as whoCanJoin } from '../screens/settings/sections/WhoCanJoinSection';
import { useAboutSummary } from './summaries/about';
import { useCleanupSummary } from './summaries/cleanup';
import { useConnectionsSummary } from './summaries/connections';
import { useLanguagesSummary } from './summaries/languages';
import { useProcessingSummary } from './summaries/processing';
import { useRecordingSummary } from './summaries/recording';
import { useSpeakersSummary } from './summaries/speakers';
import type { SectionModule, SettingsGroupId, SettingsSectionId } from './types';

// The Settings registry (K1): which section lives in which group, under which header, in which order.

export interface GroupSummary {
  text: string;
  // Turns the summary red on the group list: no speech model, a failed download, the microphone not allowed.
  needsAction: boolean;
}

export interface SettingsGroup {
  id: SettingsGroupId;
  title: string;
  icon: IconName;
  sections: readonly SettingsSectionId[];
  useSummary: () => GroupSummary;
}

export type RegisteredSection = SectionModule & {
  id: SettingsSectionId;
  group: SettingsGroupId;
  // The small caps label above the section; null when the group's one section needs none.
  header: string | null;
};

function register(
  id: SettingsSectionId,
  group: SettingsGroupId,
  header: string | null,
  module: SectionModule,
): RegisteredSection {
  return { ...module, id, group, header };
}

const sections: readonly RegisteredSection[] = [
  register('languages', 'languages', 'Languages you record in', languages),
  register('server-transcription', 'languages', 'Server transcription', serverTranscription),
  register('speech-model', 'languages', 'Speech model', speechModel),
  register('vocabulary', 'languages', 'Vocabulary', vocabulary),
  register('speakers', 'speakers', null, speakers),
  register('cleanup', 'cleanup', 'Clean-up · on your server', cleanup),
  register('ai-server', 'cleanup', 'AI on your server', aiServer),
  register('permissions', 'recording', 'Permissions', permissions),
  register('recording-start', 'recording', null, recordingStart),
  register('when-it-runs', 'processing', 'When it runs', whenItRuns),
  register('upload-storage', 'processing', 'Upload & storage', uploadStorage),
  register('agents', 'connections', 'Agents', agents),
  register('webhooks', 'connections', 'Webhooks', webhooks),
  register('account', 'account', 'Server', account),
  register('who-can-join', 'account', 'Who can join', whoCanJoin),
  register('setup', 'about', 'Setup', setup),
  register('help', 'about', 'Help', help),
  register('about-app', 'about', 'About', aboutApp),
];

export const settingsSections = Object.fromEntries(sections.map((s) => [s.id, s])) as Record<
  SettingsSectionId,
  RegisteredSection
>;

// The account group has no summary: its card on the group list says who is signed in.
function useNoSummary(): GroupSummary {
  return { text: '', needsAction: false };
}

function group(
  id: SettingsGroupId,
  title: string,
  icon: IconName,
  useSummary: () => GroupSummary,
): SettingsGroup {
  return {
    id,
    title,
    icon,
    sections: sections.filter((s) => s.group === id).map((s) => s.id),
    useSummary,
  };
}

// In the order the group list draws them.
export const settingsGroups: readonly SettingsGroup[] = [
  group('languages', 'Languages & transcription', 'globe', useLanguagesSummary),
  group('speakers', 'Speakers & voice', 'users', useSpeakersSummary),
  group('cleanup', 'Clean-up & summaries', 'sparkles', useCleanupSummary),
  group('recording', 'Recording', 'mic', useRecordingSummary),
  group('processing', 'Processing & upload', 'upload', useProcessingSummary),
  group('connections', 'Connections', 'sources', useConnectionsSummary),
  group('account', 'Account & server', 'phone', useNoSummary),
  group('about', 'About & help', 'info', useAboutSummary),
];

export function findGroup(id: string | undefined): SettingsGroup | undefined {
  return settingsGroups.find((g) => g.id === id);
}

// The route that opens a group, scrolled to a row when given.
export function groupHref(group: SettingsGroupId, rowId?: string): string {
  const base = `/settings/${group}`;
  return rowId === undefined ? base : `${base}?row=${encodeURIComponent(rowId)}`;
}

// Every section's `useVisible`, called once each in registry order so the hook count never changes. The set is
// memoized on which sections are visible, so it stays the same object until that changes.
export function useVisibleSections(): ReadonlySet<SettingsSectionId> {
  const ids: SettingsSectionId[] = [];
  for (const s of sections) {
    if ((s.useVisible ?? alwaysVisible)()) ids.push(s.id);
  }
  const key = ids.join(',');
  return useMemo(() => new Set(ids), [key]);
}

function alwaysVisible(): boolean {
  return true;
}
