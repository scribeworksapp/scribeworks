import { createFakeAuthHeaderSource } from '../../auth/fakeAuthHeaderSource';
import { createHttpRecordingsApi, type HttpPorts } from '../../upload/httpRecordingsApi';
import { createFakeSessionStore } from '../session/fakeSessionStore';
import type { RecordingsApi } from '../upload/RecordingsApi';
import type { OpenValueRow } from './openValuesTable';

const session = createFakeSessionStore({
  serverUrl: 'https://scribe.example.com/',
  secret: 'swd_secret',
  deviceId: 'd1',
  me: { id: 'u1' } as never,
});

// The client against a server that answers every call with this reply.
function client(reply: unknown): RecordingsApi {
  const body = JSON.stringify(reply);
  const ports: HttpPorts = {
    fetch: async () => new Response(body, { status: 200 }),
    uploadFile: async () => ({ status: 200, body }),
  };
  return createHttpRecordingsApi(session, ports, createFakeAuthHeaderSource(session));
}

const page = 'recordings/recording-page.json';
const sharedList = 'recordings/recordings-page.json';
const summary = 'summaries/summary-card-ready.json';
const cleanup = 'cleanup/cleanup-ready.json';
const cleanupBanner = 'cleanup/cleanup-failed.json';
const settings = 'cleanup-settings/member.json';
const speakers = 'speakers/recording-page-speakers-matched.json';
const speakersPhone = 'speakers/recording-page-speakers-phone.json';

export const recordingsOpenValues: OpenValueRow[] = [
  {
    field: 'RecordingPageView.sourceKind',
    golden: page,
    path: ['sourceKind'],
    read: (reply) => client(reply).getRecording('r1'),
  },
  {
    field: 'RecordingPageView.access',
    golden: page,
    path: ['access'],
    read: (reply) => client(reply).getRecording('r1'),
  },
  {
    field: 'RecordingRow.sourceKind',
    golden: sharedList,
    path: ['rows', 0, 'sourceKind'],
    read: (reply) => client(reply).listShared(),
  },
  {
    field: 'RecordingRow.access',
    golden: sharedList,
    path: ['rows', 0, 'access'],
    read: (reply) => client(reply).listShared(),
  },
  {
    field: 'SourceCount.kind',
    golden: sharedList,
    path: ['sources', 0, 'kind'],
    read: (reply) => client(reply).listShared(),
  },
  {
    field: 'SummaryCardView.state',
    golden: summary,
    path: ['state'],
    read: (reply) => client(reply).getSummary('r1'),
  },
  {
    field: 'CleanupView.state',
    golden: cleanup,
    path: ['state'],
    read: (reply) => client(reply).getCleanup('r1'),
  },
  {
    field: 'CleanupView.mode',
    golden: cleanup,
    path: ['mode'],
    read: (reply) => client(reply).getCleanup('r1'),
  },
  {
    field: 'CleanupView.defaultMode',
    golden: cleanup,
    path: ['defaultMode'],
    read: (reply) => client(reply).getCleanup('r1'),
  },
  {
    field: 'CleanupView.openIn',
    golden: cleanup,
    path: ['openIn'],
    read: (reply) => client(reply).getCleanup('r1'),
  },
  {
    field: 'CleanupModeView.id',
    golden: cleanup,
    path: ['modes', 0, 'id'],
    read: (reply) => client(reply).getCleanup('r1'),
  },
  {
    // The same schema in the settings reply, which has its own reader.
    field: 'CleanupModeView.id',
    golden: settings,
    path: ['modes', 0, 'id'],
    read: (reply) => client(reply).getCleanupSettings(),
  },
  {
    field: 'CleanupBannerView.kind',
    golden: cleanupBanner,
    path: ['banner', 'kind'],
    read: (reply) => client(reply).getCleanup('r1'),
  },
  {
    field: 'CleanupActionView.kind',
    golden: cleanupBanner,
    path: ['banner', 'action', 'kind'],
    read: (reply) => client(reply).getCleanup('r1'),
  },
  {
    field: 'CleanupSettingsView.openIn',
    golden: settings,
    path: ['openIn'],
    read: (reply) => client(reply).getCleanupSettings(),
  },
  {
    field: 'CleanupSettingsView.defaultMode',
    golden: settings,
    path: ['defaultMode'],
    read: (reply) => client(reply).getCleanupSettings(),
  },
  {
    field: 'CleanupModelView.state',
    golden: settings,
    path: ['model', 'state'],
    read: (reply) => client(reply).getCleanupSettings(),
  },
  {
    field: 'SpeakersView.state',
    golden: speakers,
    path: ['speakers', 'state'],
    read: (reply) => client(reply).getRecording('r1'),
  },
  {
    field: 'SpeakersView.source',
    golden: speakersPhone,
    path: ['speakers', 'source'],
    read: (reply) => client(reply).getRecording('r1'),
  },
  {
    field: 'SpeakerRow.match',
    golden: speakers,
    path: ['speakers', 'rows', 1, 'match'],
    read: (reply) => client(reply).getRecording('r1'),
  },
  {
    field: 'SpeakerRow.unmatch',
    golden: 'speakers/recording-page-speakers-shared-owner.json',
    path: ['speakers', 'rows', 1, 'unmatch'],
    read: (reply) => client(reply).getRecording('r1'),
  },
  {
    field: 'TranscriptionStatusView.state',
    golden: 'recordings/recording-page-server-running.json',
    path: ['transcription', 'state'],
    read: (reply) => client(reply).getRecording('r1'),
  },
];
