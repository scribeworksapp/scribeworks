import type {
  SummaryAdminDefaults,
  SummaryEndpoint,
  SummaryMode,
} from '../../../api/summarySettingsTypes';

// What the admin has typed in the form so far. The key is empty until it is replaced; an empty key is sent as null,
// which keeps the saved one.
export type SummaryDraft = {
  baseUrl: string;
  apiKey: string;
  replacingKey: boolean;
  keyHidden: boolean;
  model: string;
  contextTokens: string;
  requestTimeoutSeconds: string;
  autoSummarise: boolean;
  newPeopleMode: SummaryMode;
  newPeopleTemplateId: string | null;
};

export function draftFrom(endpoint: SummaryEndpoint, defaults: SummaryAdminDefaults): SummaryDraft {
  return {
    baseUrl: endpoint.baseUrl ?? '',
    apiKey: '',
    replacingKey: !endpoint.hasKey,
    keyHidden: false,
    model: endpoint.model ?? '',
    contextTokens: String(endpoint.contextTokens ?? 8192),
    requestTimeoutSeconds: String(endpoint.requestTimeoutSeconds ?? 120),
    autoSummarise: defaults.autoSummarise,
    newPeopleMode: defaults.newPeopleMode,
    newPeopleTemplateId: defaults.newPeopleTemplateId,
  };
}
