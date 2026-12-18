import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import type { AdminSetupView } from '../core/admin/AdminSetupApi';
import { onCodes } from '../core/languages/list';
import type { SetupFacts } from '../core/setup/types';
import { useServerTranscription } from '../serverTranscription/useServerTranscription';
import { useServices } from '../services/ServicesProvider';

// What the setup flow and the card rule need to know about this phone and server (K4). Same object until a fact changes.
// `ready` is false while an admin's server call is still out, so a wizard run can pick its steps once (D14).
export function useSetupFactsState(): { facts: SetupFacts; ready: boolean } {
  const { session, models, permissions, adminSetup, setup } = useServices();
  const current = useSyncExternalStore(session.subscribe, session.get);
  const isAdmin = current?.me.isAdmin ?? false;

  // Re-render when the selected model, its state or the language changes.
  useSyncExternalStore(models.subscribe, () => modelKey(models));
  // Starts allowed so the Permissions item doesn't flash before the first read settles. It is read again when the app
  // comes back to the foreground and when the setup store changes (a grant made in /setup or the system settings).
  const [micAllowed, setMicAllowed] = useState(true);
  useEffect(() => {
    let live = true;
    const read = () =>
      void permissions.state('microphone').then((s) => live && setMicAllowed(s === 'allowed'));
    read();
    const stopSetup = setup.subscribe(read);
    const appState = AppState.addEventListener('change', (state) => state === 'active' && read());
    return () => {
      live = false;
      stopSetup();
      appState.remove();
    };
  }, [permissions, setup]);

  // undefined: not asked yet, or not an admin. null: asked and failed.
  const [admin, setAdmin] = useState<AdminSetupView | null | undefined>(undefined);
  useEffect(() => {
    if (!isAdmin) {
      setAdmin(undefined);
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

  const { inEffect: serverTranscribes } = useServerTranscription();
  const modelStatus = models.state(models.selectedId()).status;
  const languageSet = onCodes(models.languages()).length > 0;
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
      modelMissing: modelStatus === 'missing',
      micAllowed,
      languageSet,
      serverTranscribes,
      adminSteps: hasAdminSteps ? { aiProvider, whoCanJoin } : null,
    }),
    [
      isAdmin,
      platform,
      modelStatus,
      micAllowed,
      languageSet,
      serverTranscribes,
      hasAdminSteps,
      aiProvider,
      whoCanJoin,
    ],
  );
  return { facts, ready: !isAdmin || admin !== undefined };
}

export function useSetupFacts(): SetupFacts {
  return useSetupFactsState().facts;
}

function modelKey(models: ReturnType<typeof useServices>['models']): string {
  return `${models.selectedId()}|${models.state(models.selectedId()).status}|${onCodes(models.languages()).join(',')}`;
}
