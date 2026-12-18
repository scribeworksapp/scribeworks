import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { createFakeAdminSetupApi } from '../core/admin/fakeAdminSetupApi';
import { createFakePermissions } from '../core/permissions/fakePermissions';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import type { Session } from '../core/session/SessionStore';
import { createFakeModelStore } from '../core/transcribe/fakeTranscribe';
import { createFakeServerTranscriptionSettings } from '../core/transcription/fakeServerTranscriptionSettings';
import { fakeOptions, fakeOptionsOff } from '../core/transcription/fakeTranscriptionApi';
import type { TranscriptionOptions } from '../core/transcription/TranscriptionApi';
import type { Services } from '../services/Services';
import { ServicesProvider } from '../services/ServicesProvider';
import { AppState, type AppStateStatus } from 'react-native';
import { createFakeSetupStore } from '../core/setup/fakeSetupStore';
import { useSetupFacts, useSetupFactsState } from './useSetupFacts';

const sessionFor = (isAdmin: boolean): Session => ({
  serverUrl: 'https://scribe.example.com',
  secret: 'swd_x',
  deviceId: 'd1',
  me: {
    signedIn: true,
    name: 'Priya Shah',
    email: 'priya@example.com',
    photoUrl: null,
    state: 'approved',
    isAdmin,
  },
});

async function setup(isAdmin: boolean, overrides: Partial<Services> = {}) {
  const adminSetup = createFakeAdminSetupApi();
  const services: Partial<Services> = {
    session: createFakeSessionStore(sessionFor(isAdmin)),
    models: createFakeModelStore(),
    permissions: createFakePermissions({ microphone: 'ask' }),
    adminSetup,
    ...overrides,
  };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ServicesProvider overrides={services}>{children}</ServicesProvider>
  );
  const hook = await renderHook(() => useSetupFacts(), { wrapper });
  return { adminSetup, hook };
}

let onAppState: (state: AppStateStatus) => void = () => undefined;

function wrapperWith(overrides: Partial<Services>) {
  const services: Partial<Services> = {
    session: createFakeSessionStore(sessionFor(false)),
    models: createFakeModelStore(),
    permissions: createFakePermissions(),
    adminSetup: createFakeAdminSetupApi(),
    ...overrides,
  };
  return ({ children }: { children: ReactNode }) => (
    <ServicesProvider overrides={services}>{children}</ServicesProvider>
  );
}

describe('useSetupFacts', () => {
  beforeEach(() => {
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
      onAppState = handler;
      return { remove: () => undefined };
    });
  });
  afterEach(() => jest.restoreAllMocks());

  it('FactsAskTheServerOnlyForAnAdmin', async () => {
    const member = await setup(false);
    await waitFor(() => expect(member.hook.result.current.micAllowed).toBe(false));
    expect(member.adminSetup.calls).toEqual([]);
    expect(member.hook.result.current).toMatchObject({
      isAdmin: false,
      adminSteps: null,
      languageSet: false,
    });

    const admin = await setup(true);
    await waitFor(() =>
      expect(admin.hook.result.current.adminSteps).toEqual({ aiProvider: true, whoCanJoin: true }),
    );
    expect(admin.adminSetup.calls.map((c) => c.method)).toEqual(['setup']);
  });

  it('FactsLeaveOutAdminStepsWhenSetupFails', async () => {
    const adminSetup = createFakeAdminSetupApi();
    adminSetup.failWith('setup', 'invalid_kind');
    const { hook } = await setup(true, { adminSetup });
    await waitFor(() => expect(adminSetup.calls.length).toBe(1));
    expect(hook.result.current.isAdmin).toBe(true);
    expect(hook.result.current.adminSteps).toBeNull();
  });

  it('leaves the admin steps out once the server has an AI provider', async () => {
    const adminSetup = createFakeAdminSetupApi({
      setup: {
        aiProvider: { show: false, reason: 'configured', providerName: 'OpenRouter' },
        whoCanJoin: { show: true, reason: null },
      },
    });
    const { hook } = await setup(true, { adminSetup });
    await waitFor(() => expect(adminSetup.calls.length).toBe(1));
    expect(hook.result.current.adminSteps).toBeNull();
  });

  it('reads the microphone, the model and the language', async () => {
    const models = createFakeModelStore();
    await models.setLanguages([{ code: 'th', on: true }]);
    const { hook } = await setup(false, { models, permissions: createFakePermissions() });
    await waitFor(() => expect(hook.result.current.micAllowed).toBe(true));
    expect(hook.result.current).toMatchObject({
      modelReady: true,
      modelFailed: false,
      modelMissing: false,
      languageSet: true,
    });
  });

  it('languageSet means any language is on', async () => {
    const models = createFakeModelStore();
    await models.setLanguages(models.languages().map((item) => ({ ...item, on: false })));
    const { hook } = await setup(false, { models, permissions: createFakePermissions() });
    await waitFor(() => expect(hook.result.current.micAllowed).toBe(true));
    expect(hook.result.current.languageSet).toBe(false);
  });

  it('returns the same object across renders until a fact changes', async () => {
    const { hook } = await setup(false, { permissions: createFakePermissions() });
    await waitFor(() => expect(hook.result.current.micAllowed).toBe(true));
    const first = hook.result.current;
    await hook.rerender({});
    expect(hook.result.current).toBe(first);
  });

  it('starts with the microphone allowed so the Permissions item does not flash', async () => {
    const seen: boolean[] = [];
    const permissions = createFakePermissions({ microphone: 'ask' });
    const hook = await renderHook(
      () => {
        const facts = useSetupFacts();
        seen.push(facts.micAllowed);
        return facts;
      },
      { wrapper: wrapperWith({ permissions }) },
    );
    expect(seen[0]).toBe(true);
    await waitFor(() => expect(hook.result.current.micAllowed).toBe(false));
  });

  it('reads the microphone again when the app returns to the foreground', async () => {
    const permissions = createFakePermissions({ microphone: 'ask' });
    const { hook } = await setup(false, { permissions });
    await waitFor(() => expect(hook.result.current.micAllowed).toBe(false));
    await permissions.request('microphone');
    await act(async () => onAppState('active'));
    await waitFor(() => expect(hook.result.current.micAllowed).toBe(true));
  });

  it('reads the microphone again when the setup store changes', async () => {
    const permissions = createFakePermissions({ microphone: 'ask' });
    const setupStore = createFakeSetupStore();
    const { hook } = await setup(false, { permissions, setup: setupStore });
    await waitFor(() => expect(hook.result.current.micAllowed).toBe(false));
    await permissions.request('microphone');
    await act(async () => setupStore.setStep('permissions', 'done'));
    await waitFor(() => expect(hook.result.current.micAllowed).toBe(true));
  });

  it('keeps an admin not ready, and admin steps out, until the server answers', async () => {
    const session = createFakeSessionStore(sessionFor(false));
    const seen: { isAdmin: boolean; ready: boolean; steps: boolean }[] = [];
    const hook = await renderHook(
      () => {
        const state = useSetupFactsState();
        seen.push({
          isAdmin: state.facts.isAdmin,
          ready: state.ready,
          steps: state.facts.adminSteps !== null,
        });
        return state;
      },
      { wrapper: wrapperWith({ session }) },
    );
    expect(hook.result.current.ready).toBe(true);
    await act(async () => session.set(sessionFor(true)));
    await waitFor(() => expect(hook.result.current.facts.adminSteps).not.toBeNull());
    expect(hook.result.current.ready).toBe(true);
    // No render ever claimed ready for an admin whose server answer had not arrived.
    expect(seen.filter((s) => s.isAdmin && s.ready && !s.steps)).toEqual([]);
  });

  it('keeps the facts and the state the same objects across renders', async () => {
    const hook = await renderHook(() => useSetupFactsState(), { wrapper: wrapperWith({}) });
    await waitFor(() => expect(hook.result.current.ready).toBe(true));
    const first = hook.result.current.facts;
    await hook.rerender({});
    expect(hook.result.current.facts).toBe(first);
  });
});

describe('useSetupFacts serverTranscribes', () => {
  const withServer = (on: boolean, options: TranscriptionOptions | null) => ({
    serverTranscriptionSettings: createFakeServerTranscriptionSettings({ on }),
    transcriptionOptions: {
      get: () => options,
      ready: async () => undefined,
      subscribe: () => () => undefined,
      refresh: async () => undefined,
    },
  });

  it.each([
    ['on and offered', true, fakeOptions, true],
    ['off', false, fakeOptions, false],
    ['on but nothing usable', true, { ...fakeOptions, models: [], defaultRef: null }, false],
    ['on but not shown', true, fakeOptionsOff, false],
    ['on but not loaded', true, null, false],
  ])('is %s: %s', async (_name, on, options, expected) => {
    const { hook } = await setup(false, withServer(on, options));
    expect(hook.result.current.serverTranscribes).toBe(expected);
  });
});
