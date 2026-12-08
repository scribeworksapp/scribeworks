import { ApiFailure } from '../upload/RecordingsApi';
import type { AiApi, AiSettingsView, RecordingAiView } from './AiApi';

export type FakeAiMethod = 'getAiSettings' | 'getRecordingAi';

export interface FakeAiApi extends AiApi {
  // Every call that reached the fake, in order.
  calls: { method: FakeAiMethod; args: unknown[] }[];
  // Makes the next calls of a method reject with the failure; null stops it.
  failWith(method: FakeAiMethod, failure: ApiFailure | null): void;
  // What getRecordingAi gives next (null = no AI card); defaults to the golden's data.
  recordingAi: RecordingAiView | null;
}

const fakeProvider = '6b1d2e0a-4c5f-4a7e-9d21-0f3a8c5b7e11';
const localProvider = '7c2e3f1b-5d6a-4b8f-8e32-1a4b9d6c8f22';

const defaultModel = {
  model: { providerId: fakeProvider, modelId: 'anthropic/claude-haiku-5.5' },
  modelLabel: 'Claude Haiku 5.5',
  providerName: 'OpenRouter',
  where: 'cloud' as const,
  fallback: { providerId: fakeProvider, modelId: 'google/gemini-3.1-flash-lite' },
  fallbackLabel: 'Gemini 3.1 Flash Lite',
  fallbackProviderName: 'OpenRouter',
  fallbackWhere: 'cloud' as const,
  perHourLabel: '$0.016',
  note: null,
  locked: false,
};

// The golden member view: three tasks, Clean-up on a local model.
function settings(): AiSettingsView {
  return {
    isAdmin: false,
    notSetUp: false,
    notSetUpNote: null,
    lockedByEnvironment: false,
    privacyNote:
      "Transcript text for 2 of 3 tasks leaves your network, to OpenRouter and the model's host. OpenRouter is set to use only hosts that don't keep the text. Audio never goes to an LLM.",
    denyDataCollection: true,
    denyDataCollectionNote:
      'Sends provider.data_collection = deny on every OpenRouter call. Some cheap and free models disappear from the picker.',
    providers: [],
    tasks: [
      { task: 'default', taskLabel: 'Default', usesDefault: false, ...defaultModel },
      { task: 'summary', taskLabel: 'Summary', usesDefault: true, ...defaultModel },
      {
        task: 'cleanup',
        taskLabel: 'Clean-up',
        usesDefault: false,
        model: { providerId: localProvider, modelId: 'qwen3:14b' },
        modelLabel: 'qwen3:14b',
        providerName: 'Office GPU',
        where: 'local',
        fallback: { providerId: localProvider, modelId: 'gemma3:12b' },
        fallbackLabel: 'gemma3:12b',
        fallbackProviderName: 'Office GPU',
        fallbackWhere: 'local',
        perHourLabel: 'free',
        note: null,
        locked: false,
      },
    ],
  };
}

function recordingAi(): RecordingAiView {
  return {
    tasks: [
      {
        task: 'summary',
        label: 'Summary',
        where: 'cloud',
        modelLabel: 'Claude Haiku 5.5',
        providerName: 'OpenRouter',
        tokensLabel: '14,210 in · 812 out',
        costLabel: '$0.018',
        byFallback: false,
        fallbackNote: null,
        splitNote: null,
        waitingFor: null,
      },
      {
        task: 'cleanup',
        label: 'Clean-up',
        where: 'local',
        modelLabel: 'qwen3:14b',
        providerName: 'Office GPU',
        tokensLabel: '13,950 in · 13,402 out',
        costLabel: 'free',
        byFallback: false,
        fallbackNote: null,
        splitNote: null,
        waitingFor: null,
      },
    ],
    totalLabel: '$0.018',
    footnote: "Server's models. Cost as OpenRouter reported it.",
    regenerate: {
      options: [
        {
          model: { providerId: fakeProvider, modelId: 'anthropic/claude-haiku-5.5' },
          label: 'Regenerate with Claude Haiku 5.5',
          subLabel: 'The Summary model · ≈ $0.016',
          costLabel: '≈ $0.016',
          where: 'cloud',
        },
        {
          model: { providerId: localProvider, modelId: 'qwen3:14b' },
          label: 'Regenerate with qwen3:14b',
          subLabel: 'Office GPU · Local · free',
          costLabel: 'free',
          where: 'local',
        },
      ],
      canPick: true,
    },
  };
}

export function createFakeAiApi(): FakeAiApi {
  const failures = new Map<FakeAiMethod, ApiFailure>();
  const fake: FakeAiApi = {
    calls: [],
    recordingAi: recordingAi(),
    failWith(method, failure) {
      if (failure) failures.set(method, failure);
      else failures.delete(method);
    },
    getAiSettings: async () => {
      fake.calls.push({ method: 'getAiSettings', args: [] });
      const failure = failures.get('getAiSettings');
      if (failure) throw failure;
      return settings();
    },
    getRecordingAi: async (serverId) => {
      fake.calls.push({ method: 'getRecordingAi', args: [serverId] });
      const failure = failures.get('getRecordingAi');
      if (failure) throw failure;
      return fake.recordingAi;
    },
  };
  return fake;
}
