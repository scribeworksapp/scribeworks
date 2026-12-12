import { renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { createFakeAdminSetupApi } from '../core/admin/fakeAdminSetupApi';
import { createFakePermissions } from '../core/permissions/fakePermissions';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import type { Session } from '../core/session/SessionStore';
import { createFakeModelStore } from '../core/transcribe/fakeTranscribe';
import type { Services } from '../services/Services';
import { ServicesProvider } from '../services/ServicesProvider';
import { useSetupFacts } from './useSetupFacts';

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

describe('useSetupFacts', () => {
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
    await models.setLanguage('th');
    const { hook } = await setup(false, { models, permissions: createFakePermissions() });
    await waitFor(() => expect(hook.result.current.micAllowed).toBe(true));
    expect(hook.result.current).toMatchObject({
      modelReady: true,
      modelFailed: false,
      languageSet: true,
    });
  });

  it('returns the same object across renders until a fact changes', async () => {
    const { hook } = await setup(false, { permissions: createFakePermissions() });
    await waitFor(() => expect(hook.result.current.micAllowed).toBe(true));
    const first = hook.result.current;
    await hook.rerender({});
    expect(hook.result.current).toBe(first);
  });
});
