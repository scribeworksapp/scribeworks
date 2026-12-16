import { createHttpAccountApi } from '../../account/httpAccountApi';
import { createFakeAuthHeaderSource } from '../../auth/fakeAuthHeaderSource';
import { createHttpRecordingsApi, type HttpPorts } from '../../upload/httpRecordingsApi';
import { createHttpAdminSetupApi } from '../admin/httpAdminSetupApi';
import { createHttpAiApi } from '../ai/httpAiApi';
import { createFakeSessionStore } from '../session/fakeSessionStore';
import type { OpenValueRow } from './openValuesTable';

const session = createFakeSessionStore({
  serverUrl: 'https://scribe.example.com/',
  secret: 'swd_secret',
  deviceId: 'd1',
  me: { id: 'u1' } as never,
});
const authHeaders = createFakeAuthHeaderSource(session);

// The clients against a server that answers every call with this reply.
function ports(reply: unknown): HttpPorts {
  const body = JSON.stringify(reply);
  return {
    fetch: async () => new Response(body, { status: 200 }),
    uploadFile: async () => ({ status: 200, body }),
  };
}

const recordings = (reply: unknown) => createHttpRecordingsApi(session, ports(reply), authHeaders);
const account = (reply: unknown) => createHttpAccountApi(session, ports(reply), authHeaders);
const ai = (reply: unknown) => createHttpAiApi(session, ports(reply), authHeaders);
const admin = (reply: unknown) => createHttpAdminSetupApi(session, ports(reply), authHeaders);

const optionsGolden = 'identity/auth-options.json';
const aiSettings = 'ai/settings-member.json';
const recordingAi = 'ai/recording-ai-fallback-split.json';
const adminSetup = 'setup/admin-setup.json';

export const accountOpenValues: OpenValueRow[] = [
  {
    field: 'MeView.state',
    golden: 'identity/me.json',
    path: ['state'],
    read: (reply) => recordings(reply).me(),
  },
  {
    field: 'AuthOptionsView.mode',
    golden: optionsGolden,
    path: ['mode'],
    read: (reply) => account(reply).options(),
  },
  {
    field: 'AuthOptionsView.signupMode',
    golden: optionsGolden,
    path: ['signupMode'],
    read: (reply) => account(reply).options(),
  },
  {
    field: 'TaskModelView.task',
    golden: aiSettings,
    path: ['tasks', 0, 'task'],
    read: (reply) => ai(reply).getAiSettings(),
  },
  {
    field: 'TaskModelView.where',
    golden: aiSettings,
    path: ['tasks', 0, 'where'],
    read: (reply) => ai(reply).getAiSettings(),
  },
  {
    field: 'TaskModelView.fallbackWhere',
    golden: aiSettings,
    path: ['tasks', 0, 'fallbackWhere'],
    read: (reply) => ai(reply).getAiSettings(),
  },
  {
    field: 'RecordingAiTaskView.task',
    golden: recordingAi,
    path: ['tasks', 0, 'task'],
    read: (reply) => ai(reply).getRecordingAi('r1'),
  },
  {
    field: 'RecordingAiTaskView.where',
    golden: recordingAi,
    path: ['tasks', 0, 'where'],
    read: (reply) => ai(reply).getRecordingAi('r1'),
  },
  {
    field: 'RegenerateOptionView.where',
    golden: recordingAi,
    path: ['regenerate', 'options', 0, 'where'],
    read: (reply) => ai(reply).getRecordingAi('r1'),
  },
  {
    field: 'AiProviderStepView.reason',
    golden: adminSetup,
    path: ['aiProvider', 'reason'],
    read: (reply) => admin(reply).setup(),
  },
  {
    field: 'WhoCanJoinStepView.reason',
    golden: adminSetup,
    path: ['whoCanJoin', 'reason'],
    read: (reply) => admin(reply).setup(),
  },
  {
    field: 'SignUpSettingsView.mode',
    golden: 'identity/sign-up-settings.json',
    path: ['mode'],
    read: (reply) => admin(reply).signUp(),
  },
  {
    field: 'PhoneTermView.list',
    golden: 'vocabulary/phone.json',
    path: ['rows', 0, 'list'],
    read: (reply) => recordings(reply).getPhoneVocabulary(),
  },
  {
    field: 'TermRowView.flags',
    golden: 'vocabulary/add-result.json',
    path: ['term', 'flags', 0],
    read: (reply) =>
      recordings(reply).addTerm({
        list: 'mine',
        writeAs: 'Halyard',
        heardAs: [],
        note: null,
        source: 'typed',
        fromRecordingId: null,
        cleanUpRecordingIds: [],
      }),
  },
];
