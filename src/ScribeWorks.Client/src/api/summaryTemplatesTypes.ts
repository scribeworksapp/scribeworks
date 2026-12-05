import type { SummarySection as SummaryResultSection } from './summaryTypes';

// C4: summary templates. Mirrors src/contracts/summary-templates/*.json.
export type TemplateKind = 'builtIn' | 'server' | 'personal';
export type TemplateScope = 'server' | 'personal';

export type TemplateRow = {
  id: string;
  name: string;
  kind: TemplateKind;
  changed: boolean;
  updateAvailable: boolean;
  whenToUse: string;
  sectionsLabel: string;
  inDetect: boolean;
  isFallback: boolean;
  duplicatedFromName: string | null;
  canEdit: boolean;
  canDuplicate: boolean;
  canDelete: boolean;
  canReset: boolean;
};

// GET /api/summary-templates
export type TemplatesPage = {
  server: TemplateRow[];
  yours: TemplateRow[];
  canCreateServer: boolean;
};

export type TemplateSectionSpec = { heading: string; instruction: string };

export type TryRecording = { id: string; title: string; recordedLabel: string };

// GET /api/summary-templates/new and /{id}; the body of the 200 of POST, PUT, reset and duplicate
export type TemplateView = {
  id: string | null;
  name: string;
  kind: TemplateKind;
  scope: TemplateScope;
  canChooseScope: boolean;
  whenToUse: string;
  inDetect: boolean;
  isFallback: boolean;
  changed: boolean;
  updateAvailable: boolean;
  version: number;
  sections: TemplateSectionSpec[];
  instructions: string;
  canEdit: boolean;
  canDelete: boolean;
  canReset: boolean;
  recordings: TryRecording[];
};

// POST and PUT /api/summary-templates
export type SaveTemplateRequest = {
  name: string;
  scope: TemplateScope;
  whenToUse: string;
  inDetect: boolean;
  sections: TemplateSectionSpec[];
  instructions: string;
};

// POST /api/summary-templates/try
export type TryRequest = { template: SaveTemplateRequest; recordingId: string };

export type TryResponse = {
  sections: SummaryResultSection[];
  tookLabel: string;
  partsLabel: string;
};
