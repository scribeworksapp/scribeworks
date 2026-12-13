// Sample data for the summaries pictures: the six built-in templates, as Settings › Summary templates lists them.
import type { TemplateRow, TemplatesPage } from '../../src/api/summaryTemplatesTypes';

const builtIn = (
  n: number,
  name: string,
  whenToUse: string,
  sectionsLabel: string,
  extra: Partial<TemplateRow> = {},
): TemplateRow => ({
  id: `1d5e7a90-4c2b-4e83-b6f1-90a3c7d2e${String(n).padStart(3, '0')}`,
  name,
  kind: 'builtIn',
  changed: false,
  updateAvailable: false,
  whenToUse,
  sectionsLabel,
  inDetect: true,
  isFallback: false,
  duplicatedFromName: null,
  canEdit: true,
  canDuplicate: true,
  canDelete: false,
  canReset: false,
  ...extra,
});

export const TEMPLATES: TemplatesPage = {
  server: [
    builtIn(
      1,
      'Meeting',
      'Several people discussing work: syncs, planning, project calls',
      'Overview · Key points · Decisions · Action items',
    ),
    builtIn(
      2,
      'Interview',
      'One side asks questions, the other answers: hiring, research, podcasts',
      'Overview · Topics · Notable answers · Follow-ups',
    ),
    builtIn(
      3,
      'Lecture',
      'One person teaching or presenting, with few interruptions',
      'Overview · Main ideas · Terms · Questions to review',
    ),
    builtIn(
      4,
      '1:1',
      'Two people: a manager and a report, coaching, mentoring',
      'Overview · Topics · Decisions · Action items · Next time',
    ),
    builtIn(
      5,
      'Voice note',
      'One person talking to themselves: ideas, reminders, dictation',
      'Summary · To-dos',
    ),
    builtIn(6, 'General', 'When nothing else fits', 'Overview · Key points · Action items', {
      inDetect: false,
      isFallback: true,
    }),
  ],
  yours: [],
  canCreateServer: true,
};
