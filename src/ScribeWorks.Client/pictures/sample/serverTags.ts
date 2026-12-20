// Sample data for the server transcription, tags and corrections pictures.
import type { TagRow, TagsPage } from '../../src/api/tagsTypes';
import type { TranscriptionAdminView } from '../../src/api/transcriptionTypes';

// Settings > Transcription on a 6 GB server: server transcription on, two models downloaded and offered, one downloading,
// and Whisper large-v3 greyed because it needs 7 GB. Sizes, memory and names are the server's own catalogue.
export const TRANSCRIPTION_ADMIN: TranscriptionAdminView = {
  enabled: true,
  enabledNote: 'On. People turn it on for themselves on their phone.',
  stats: {
    running: 0,
    waiting: 1,
    last7DaysLabel: '14 recordings · 9 h 20 min of audio',
    failed: 0,
  },
  localModels: [
    {
      ref: 'local/whisper-large-v3-turbo-int8',
      id: 'whisper-large-v3-turbo-int8',
      name: 'Whisper large-v3-turbo · int8',
      languagesLabel: '99 languages',
      sizeLabel: '1 GB',
      needsLabel: '3.5 GB',
      place: 'on_instance',
      progressPct: null,
      offered: true,
      isDefault: true,
      canOffer: true,
      greyedReason: null,
    },
    {
      ref: 'local/parakeet-tdt-0.6b-v3-int8',
      id: 'parakeet-tdt-0.6b-v3-int8',
      name: 'Parakeet TDT 0.6B v3 · int8',
      languagesLabel: '25 European languages',
      sizeLabel: '0.7 GB',
      needsLabel: '2.5 GB',
      place: 'on_instance',
      progressPct: null,
      offered: true,
      isDefault: false,
      canOffer: true,
      greyedReason: null,
    },
    {
      ref: 'local/cohere-transcribe-v1-int8',
      id: 'cohere-transcribe-v1-int8',
      name: 'Cohere Transcribe · int8',
      languagesLabel: '14 languages',
      sizeLabel: '2.9 GB',
      needsLabel: '5 GB',
      place: 'downloading',
      progressPct: 35,
      offered: false,
      isDefault: false,
      canOffer: false,
      greyedReason: null,
    },
    {
      ref: 'local/whisper-large-v3-int8',
      id: 'whisper-large-v3-int8',
      name: 'Whisper large-v3 · int8',
      languagesLabel: '99 languages',
      sizeLabel: '1.8 GB',
      needsLabel: '7 GB',
      place: 'not_downloaded',
      progressPct: null,
      offered: false,
      isDefault: false,
      canOffer: false,
      greyedReason: 'Needs 7 GB of memory; this server has 6 GB',
    },
  ],
  memoryLabel: '6 GB on this server',
  instancesLabel: null,
  storageLabel: 'This instance only',
  storageNote: null,
  cloudAllowed: false,
  cloudNote: 'Meeting audio is sent to the provider you add. Each person agrees once per provider.',
  cloudModels: [],
  providers: [],
  defaultRef: 'local/whisper-large-v3-turbo-int8',
};

const tag = (
  n: number,
  name: string,
  description: string,
  colour: string,
  recordings: number,
): TagRow => ({
  id: `5a1c7d20-3b4e-4c68-9f01-00000000000${n}`,
  name,
  description,
  colour,
  recordings,
});

export const TAG_ROWS: TagRow[] = [
  tag(1, 'Hiring', 'Interviews, candidate debriefs and anything about open roles.', '#2f7fd8', 6),
  tag(2, 'Lectures', 'Talks and courses I listen to, not meetings I am in.', '#7a4fd1', 4),
  tag(3, 'Planning', 'Weekly planning, roadmap and release decisions.', '#1f9d6b', 11),
  tag(4, 'Suppliers', 'Calls with suppliers and contractors, in any language.', '#d9822b', 3),
  tag(5, 'Personal', '', '#c2457a', 2),
];

export const TAGS_PAGE: TagsPage = { rows: TAG_ROWS, countLabel: '5 of 50 tags', fullLabel: null };
