import { useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { SignInScreen } from '../screens/signIn/SignInScreen';
import { liveConnector, startLive } from '../live/startLive';
import { refreshMe, refreshMeOnForeground } from '../session/refreshMe';
import { useTheme } from '../theme';
import { useServices } from './ServicesProvider';

export const gateTestIds = { waiting: 'gate-waiting-for-approval' } as const;

// With no session, sign-in; with one, the app, and a banner over it while the admin hasn't approved the person (S8). While
// signed in, `me` is refreshed on launch and each foreground, so an approval arrives and a session the server ended signs out.
// In the foreground a live connection brings both at once: accountChanged, each move into live and a refused connection
// re-read `me`.
export function SessionGate({ children }: { children: ReactNode }) {
  const { session, api, live } = useServices();
  const { colors } = useTheme();
  const current = useSyncExternalStore(session.subscribe, session.get);
  const signedIn = current !== null;

  useEffect(() => {
    if (!signedIn) return;
    const fetchMe = () => api.me();
    const refresh = () => void refreshMe(session, fetchMe);
    const stopRefresh = refreshMeOnForeground(session, fetchMe, AppState);
    const stopLive = startLive(session, AppState, liveConnector(session, live), refresh, refresh);
    return () => {
      stopRefresh();
      stopLive();
    };
  }, [signedIn, session, api, live]);

  if (!current) return <SignInScreen />;
  if (current.me.state !== 'pending') return <>{children}</>;
  return (
    <View style={styles.fill}>
      <View
        testID={gateTestIds.waiting}
        accessibilityRole="alert"
        style={[styles.banner, { backgroundColor: colors.waitSoft }]}
      >
        <Text style={{ color: colors.wait }}>
          An admin hasn&apos;t approved this account yet. Nothing uploads until they do.
        </Text>
      </View>
      <View style={styles.fill}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  banner: { padding: 12 },
});
