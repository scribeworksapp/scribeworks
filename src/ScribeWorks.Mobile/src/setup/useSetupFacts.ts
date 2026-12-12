import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import type { AdminSetupView } from '../core/admin/AdminSetupApi';
import type { SetupFacts } from '../core/setup/types';
import { useServices } from '../services/ServicesProvider';

// What the setup flow and the card rule need to know about this phone and server (K4). Same object until a fact changes.
// `ready` is false while an admin's server call is still out, so a wizard run can pick its steps once (D14).
export function useSetupFactsState(): { facts: SetupFacts; ready: boolean } {
  const { session, models, permissions, adminSetup } = useServices();
  const current = useSyncExternalStore(session.subscribe, session.get);
  const isAdmin = current?.me.isAdmin ?? false;

  // Re-render when the selected model, its state or the language changes.
  useSyncExternalStore(models.subscribe, () => modelKey(models));
  const [micAllowed, setMicAllowed] = useState(false);
  useEffect(() => {
    let live = true;
    void permissions.state('microphone').then((s) => live && setMicAllowed(s === 'allowed'));
    return () => {
      live = false;
    };
  }, [permissions]);

  // undefined: not asked yet. null: asked and failed, or not an admin.
  const [admin, setAdmin] = useState<AdminSetupView | null | undefined>(undefined);
  useEffect(() => {
    if (!isAdmin) {
      setAdmin(null);
      return;
    }
    let live = true;
    adminSetup.setup().then(
      (view) => live && setAdmin(view),
      () => live && setAdmin(null),
    );
    return () => {
      live = false;
    };
  }, [isAdmin, adminSetup]);

  const modelStatus = models.state(models.selectedId()).status;
  const language = models.language();
  const platform: SetupFacts['platform'] = Platform.OS === 'ios' ? 'ios' : 'android';
  const aiProvider = admin?.aiProvider.show ?? false;
  const whoCanJoin = admin?.whoCanJoin.show ?? false;
  const hasAdminSteps = isAdmin && aiProvider;

  const facts = useMemo<SetupFacts>(
    () => ({
      isAdmin,
      platform,
      modelReady: modelStatus === 'ready',
      modelFailed: modelStatus === 'failed',
      micAllowed,
      languageSet: language !== 'detect',
      adminSteps: hasAdminSteps ? { aiProvider, whoCanJoin } : null,
    }),
    [isAdmin, platform, modelStatus, micAllowed, language, hasAdminSteps, aiProvider, whoCanJoin],
  );
  return { facts, ready: admin !== undefined };
}

export function useSetupFacts(): SetupFacts {
  return useSetupFactsState().facts;
}

function modelKey(models: ReturnType<typeof useServices>['models']): string {
  return `${models.selectedId()}|${models.state(models.selectedId()).status}|${models.language()}`;
}
