import {
  AdminSetupError,
  type AdminSetupApi,
  type AdminSetupView,
  type QuickSetupResult,
  type SignUpSettings,
} from './AdminSetupApi';
import type { ApiFailure } from '../upload/RecordingsApi';

export type FakeAdminMethod = 'setup' | 'signUp' | 'setSignUp' | 'quickAiSetup';

// The status and field each error code has on the server (the golden files under contracts/setup).
const codes = {
  locked_by_environment: [409, null],
  already_set_up: [409, null],
  invalid_mode: [400, 'mode'],
  invalid_domain: [400, 'allowedDomains'],
  key_refused: [400, 'apiKey'],
  unreachable: [400, 'baseUrl'],
  no_models: [400, null],
  invalid_kind: [400, 'kind'],
} as const;

export type AdminErrorCode = keyof typeof codes;

export function adminErrorFor(code: AdminErrorCode): AdminSetupError {
  const [status, field] = codes[code];
  return new AdminSetupError(status, code, field);
}

export interface FakeAdminSetupOptions {
  setup?: AdminSetupView;
  signUp?: SignUpSettings;
  quickSetup?: QuickSetupResult;
}

export interface FakeAdminSetupApi extends AdminSetupApi {
  calls: { method: FakeAdminMethod; args: unknown[] }[];
  // Makes the next calls of a method reject with the error (an AdminSetupError by code, or any ApiFailure); null stops it.
  failWith(method: FakeAdminMethod, failure: AdminErrorCode | ApiFailure | null): void;
  // What setup() gives next.
  view: AdminSetupView;
}

const providerId = '5c6a0003-6c1b-4f0e-9a3d-0a1b2c3d4e03';

export function createFakeAdminSetupApi(options: FakeAdminSetupOptions = {}): FakeAdminSetupApi {
  const failures = new Map<FakeAdminMethod, AdminSetupError | ApiFailure>();
  const fake: FakeAdminSetupApi = {
    calls: [],
    view: options.setup ?? {
      aiProvider: { show: true, reason: null, providerName: null },
      whoCanJoin: { show: true, reason: null },
    },
    failWith(method, failure) {
      if (failure === null) failures.delete(method);
      else failures.set(method, typeof failure === 'string' ? adminErrorFor(failure) : failure);
    },
    ...methods(),
  };
  let signUp: SignUpSettings = options.signUp ?? {
    mode: 'approval',
    allowedDomains: ['example.com'],
    modeLocked: false,
    domainsLocked: false,
  };

  function methods() {
    async function run<T>(method: FakeAdminMethod, args: unknown[], reply: () => T): Promise<T> {
      fake.calls.push({ method, args });
      const failure = failures.get(method);
      if (failure) throw failure;
      return reply();
    }
    return {
      setup: () => run('setup', [], () => fake.view),
      signUp: () => run('signUp', [], () => signUp),
      setSignUp: (request: { mode: SignUpSettings['mode']; allowedDomains: string[] }) =>
        run('setSignUp', [request], () => {
          signUp = { ...signUp, ...request };
          return signUp;
        }),
      quickAiSetup: (request: unknown) =>
        run(
          'quickAiSetup',
          [request],
          () =>
            options.quickSetup ?? {
              provider: { id: providerId, name: 'OpenRouter' },
              cleanup: {
                providerId,
                modelId: 'example/cleanup-model',
                label: 'Example clean-up model',
              },
              summary: {
                providerId,
                modelId: 'example/summary-model',
                label: 'Example summary model',
              },
            },
        ),
    };
  }
  return fake;
}
