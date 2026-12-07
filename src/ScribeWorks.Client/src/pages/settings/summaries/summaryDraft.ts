import type { SummaryAdminDefaults, SummaryMode } from '../../../api/summarySettingsTypes';

// What the admin has changed in the defaults so far.
export type SummaryDraft = {
  autoSummarise: boolean;
  newPeopleMode: SummaryMode;
  newPeopleTemplateId: string | null;
};

export function draftFrom(defaults: SummaryAdminDefaults): SummaryDraft {
  return {
    autoSummarise: defaults.autoSummarise,
    newPeopleMode: defaults.newPeopleMode,
    newPeopleTemplateId: defaults.newPeopleTemplateId,
  };
}
