import { usePathname, useRouter } from 'expo-router';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { shouldOpenWizard } from '../core/setup/sequence';
import { useServices } from '../services/ServicesProvider';

// Opens the wizard once after the first sign-in on this phone (D2, D24). It waits for an approved person (a pending one
// gets no wizard until approved) and marks the phone seen as the wizard opens, so reopening the app goes to Recordings.
// The setup store starts as seen until its file has loaded, so nobody is sent to the wizard before the answer is known.
export function SetupLauncher() {
  const { session, setup } = useServices();
  const current = useSyncExternalStore(session.subscribe, session.get);
  const state = useSyncExternalStore(setup.subscribe, setup.get);
  const router = useRouter();
  const pathname = usePathname();
  const opened = useRef(false);
  const approved = current !== null && current.me.state === 'approved';

  useEffect(() => {
    if (opened.current || !approved || pathname === '/setup') return;
    if (!shouldOpenWizard(state, true)) return;
    opened.current = true;
    router.replace('/setup?mode=first');
    void setup.markSeen();
  }, [approved, state, pathname, router, setup]);

  return null;
}
