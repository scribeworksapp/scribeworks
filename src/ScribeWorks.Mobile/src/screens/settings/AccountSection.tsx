import { useState, useSyncExternalStore } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useServices } from '../../services/ServicesProvider';
import { fonts, useTheme } from '../../theme';
import { settingsSectionTestIds } from '../screenTestIds';

export const accountTestIds = { signOut: 'account-sign-out' } as const;

// P6 › Account: the server, who is signed in and whether they are approved, and Sign out. Sign out ends this phone's session
// on the server (DELETE /api/auth/device-sessions/current) and clears it here. If the server can't be reached the phone still
// signs out; the session can be ended from Settings › Phones on the web.
export function AccountSection() {
  const { colors } = useTheme();
  const { session } = useServices();
  const current = useSyncExternalStore(session.subscribe, session.get);
  const [busy, setBusy] = useState(false);
  if (!current) return null;

  async function signOut() {
    if (!current) return;
    setBusy(true);
    try {
      await fetch(`${current.serverUrl}/api/auth/device-sessions/current`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${current.secret}` },
      });
    } catch {
      // Offline: still sign out here.
    } finally {
      await session.clear();
      setBusy(false);
    }
  }

  const { me } = current;
  const pending = me.state === 'pending';
  return (
    <View
      style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}
      testID={settingsSectionTestIds.account}
    >
      <View style={styles.grow}>
        <Text style={[styles.title, { color: colors.ink }]}>{current.serverUrl}</Text>
        <Text style={[styles.line, { color: colors.inkMuted }]}>
          {me.name ?? 'Signed in'} · {me.email} ·{' '}
          <Text
            testID={accountTestIds.signOut}
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void signOut()}
            style={{ color: colors.signalText, fontFamily: fonts.semibold }}
          >
            Sign out
          </Text>
        </Text>
      </View>
      <View style={[styles.pill, { backgroundColor: pending ? colors.waitSoft : colors.okSoft }]}>
        <Text style={[styles.pillText, { color: pending ? colors.wait : colors.ok }]}>
          {pending ? 'Waiting for approval' : 'Connected'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 20,
    borderWidth: 1,
    borderRadius: 20,
  },
  grow: { flex: 1, gap: 4 },
  title: { fontFamily: fonts.bold, fontSize: 18 },
  line: { fontFamily: fonts.regular, fontSize: 16 },
  pill: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  pillText: { fontFamily: fonts.semibold, fontSize: 14 },
});
