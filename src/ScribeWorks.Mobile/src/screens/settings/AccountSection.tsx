import { useEffect, useState, useSyncExternalStore } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useServices } from '../../services/ServicesProvider';
import { fonts, useTheme } from '../../theme';
import { appUrl } from '../../upload/appUrl';
import { settingsSectionTestIds } from '../screenTestIds';

export const accountTestIds = {
  signOut: 'account-sign-out',
  signedInVia: 'account-signed-in-via',
} as const;

// The part of GET /api/app/auth/options (C7) that says how this phone signed in.
interface SignInMethod {
  mode: string;
  proxy: { name: string } | null;
}

function methodLine(method: SignInMethod | null, email: string | null): string | null {
  const who = email ? ` as ${email}` : '';
  if (method?.mode === 'proxy' && method.proxy) {
    return `Signed in through ${method.proxy.name}${who}`;
  }
  if (method?.mode === 'google') return `Signed in with Google${who}`;
  return null;
}

// P6 › Account: the server, who is signed in and whether they are approved, and Sign out. Sign out ends this phone's session
// on the server (DELETE /api/app/auth/device-sessions/current) and clears it here. If the server can't be reached the phone still
// signs out; the session can be ended from Settings › Phones on the web.
export function AccountSection() {
  const { colors } = useTheme();
  const { session } = useServices();
  const current = useSyncExternalStore(session.subscribe, session.get);
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState<SignInMethod | null>(null);
  const serverUrl = current?.serverUrl;

  // P15: one read when Settings opens. If it fails the card simply shows no sign-in line.
  useEffect(() => {
    if (!serverUrl) return;
    let live = true;
    void (async () => {
      try {
        const response = await fetch(appUrl(serverUrl, '/api/auth/options'));
        if (!response.ok) return;
        const body = (await response.json()) as SignInMethod;
        if (live) setMethod(body);
      } catch {
        // Offline or not JSON: no line.
      }
    })();
    return () => {
      live = false;
    };
  }, [serverUrl]);

  if (!current) return null;

  async function signOut() {
    if (!current) return;
    setBusy(true);
    try {
      await fetch(appUrl(current.serverUrl, '/api/auth/device-sessions/current'), {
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
  const via = methodLine(method, me.email);
  return (
    <View
      style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}
      testID={settingsSectionTestIds.account}
    >
      <View style={styles.grow}>
        <Text style={[styles.title, { color: colors.ink }]}>{current.serverUrl}</Text>
        {via ? (
          <Text
            testID={accountTestIds.signedInVia}
            style={[styles.line, { color: colors.inkMuted }]}
          >
            {via}
          </Text>
        ) : null}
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
