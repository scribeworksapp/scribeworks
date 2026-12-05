import { useState, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useServices } from '../../services/ServicesProvider';
import { useTheme } from '../../theme';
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
  return (
    <View
      style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}
      testID={settingsSectionTestIds.account}
    >
      <Text style={[styles.title, { color: colors.ink }]}>{current.serverUrl}</Text>
      <Text style={{ color: colors.inkMuted }}>
        {me.name ?? 'Signed in'} · {me.email}
      </Text>
      <Text style={{ color: me.state === 'pending' ? colors.wait : colors.ok }}>
        {me.state === 'pending' ? 'Waiting for approval' : 'Connected'}
      </Text>
      <Pressable
        testID={accountTestIds.signOut}
        accessibilityRole="button"
        disabled={busy}
        onPress={() => void signOut()}
      >
        <Text style={{ color: colors.signalText, fontWeight: '600' }}>Sign out</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { padding: 16, borderWidth: 1, borderRadius: 12, gap: 6 },
  title: { fontSize: 17, fontWeight: '600' },
});
