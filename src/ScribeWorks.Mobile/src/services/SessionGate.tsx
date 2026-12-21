import { usePathname, useRouter } from 'expo-router';
import { useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { SignInScreen } from '../screens/signIn/SignInScreen';
import { liveConnector, serverRowKicker, startLive } from '../live/startLive';
import { startTitleSync } from '../live/startTitleSync';
import { onServerSignedOut, refreshMe, refreshMeOnForeground } from '../session/refreshMe';
import { Banner } from '../theme';
import { startVoicePrintSync } from '../voice/startVoicePrintSync';
import { useServices } from './ServicesProvider';

// C7: where a phone the server signed out lands, and the notice SignInScreen turns into words (S13).
export const signedOutHref = '/sign-in?notice=signed_out';

export const gateTestIds = {
  waiting: 'gate-waiting-for-approval',
  unknownState: 'gate-unknown-account-state',
  rejected: 'gate-account-rejected',
} as const;

// With no session, sign-in; with one, the app, and a banner over it while the admin hasn't approved the person (S8). While
// signed in, `me` is refreshed on launch and each foreground, so an approval arrives and a session the server ended signs out.
// When the server says the session is over (signedIn: false), the phone goes to sign-in with notice=signed_out (S13). Only
// the session is cleared; the upload queue stays, and uploads resume on the next sign-in. Signing out on the phone clears
// the session without the notice.
// In the foreground a live connection brings both at once: accountChanged, each move into live and a refused connection
// re-read `me`.
export function SessionGate({ children }: { children: ReactNode }) {
  const { session, api, live, syncVoicePrint, repo, pipeline } = useServices();
  const current = useSyncExternalStore(session.subscribe, session.get);
  const signedIn = current !== null;
  const router = useRouter();
  const pathname = usePathname();

  // Any caller of refreshMe (this gate, the home list, a shared recording) that finds the session ended lands here.
  useEffect(() => onServerSignedOut(() => router.replace(signedOutHref)), [router]);

  useEffect(() => {
    if (!signedIn) return;
    const fetchMe = () => api.me();
    const refresh = () => void refreshMe(session, fetchMe);
    const stopRefresh = refreshMeOnForeground(session, fetchMe, AppState);
    // The voice print syncs from here, in the React tree, never from a background task: at start, on each foreground
    // and when the account changes (a profile made or deleted elsewhere).
    const voice = startVoicePrintSync(session, AppState, syncVoicePrint);
    const titles = startTitleSync(repo, api, AppState);
    const kickServerRow = serverRowKicker(repo, pipeline);
    const stopLive = startLive(
      session,
      AppState,
      liveConnector(session, live),
      () => {
        refresh();
        voice.accountChanged();
      },
      refresh,
      (recordingId) => {
        kickServerRow(recordingId);
        titles.recordingChanged(recordingId);
      },
    );
    return () => {
      stopRefresh();
      stopLive();
      voice.stop();
      titles.stop();
    };
  }, [signedIn, session, api, live, syncVoicePrint, repo, pipeline]);

  // Signed out: sign-in. At /sign-in itself the navigator stays mounted, so a server sign-out that navigated there (S13) keeps
  // its route and its notice param.
  if (!current) return pathname === '/sign-in' ? <>{children}</> : <SignInScreen />;
  const { state } = current.me;
  if (state !== 'pending' && state !== 'unknown' && state !== 'rejected') return <>{children}</>;
  // An account state this build doesn't know is not treated as approved: the app says so and offers nothing more.
  return (
    <View style={styles.fill}>
      {state === 'pending' ? (
        <Banner
          testID={gateTestIds.waiting}
          tone="needs"
          text="Waiting for an admin · nothing uploads yet"
        />
      ) : state === 'rejected' ? (
        <Banner
          testID={gateTestIds.rejected}
          tone="needs"
          text="This account was not approved · nothing uploads"
        />
      ) : (
        <Banner
          testID={gateTestIds.unknownState}
          tone="needs"
          text="Account status not recognised · update the app"
        />
      )}
      <View style={styles.fill}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
