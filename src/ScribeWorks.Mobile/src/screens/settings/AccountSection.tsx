/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useRouter } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ApiFailure } from '../../core/upload/RecordingsApi';
import { refreshMe } from '../../session/refreshMe';
import { useServices } from '../../services/ServicesProvider';
import { fonts, Icon, useTheme } from '../../theme';
import { appUrl } from '../../upload/appUrl';
import { settingsSectionTestIds } from '../screenTestIds';

export const accountTestIds = {
  signOut: 'account-sign-out',
  signedInVia: 'account-signed-in-via',
  thisPhone: 'account-this-phone',
  role: 'account-role',
  shared: 'account-shared',
} as const;

// The part of GET /api/app/auth/options (C7) that says how this phone signed in.
interface SignInMethod {
  mode: string;
  proxy: { name: string } | null;
}

// The current row of GET /api/app/auth/device-sessions: the phone's own name and the server's signedInLabel, shown as sent.
interface ThisPhone {
  deviceName: string;
  signedInLabel: string;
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
  const { session, api, authHeaders } = useServices();
  const current = useSyncExternalStore(session.subscribe, session.get);
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState<SignInMethod | null>(null);
  const [thisPhone, setThisPhone] = useState<ThisPhone | null>(null);
  const [sharedCount, setSharedCount] = useState<number | null>(null);
  const router = useRouter();
  const serverUrl = current?.serverUrl;
  const secret = current?.secret;

  // P15: one read when Settings opens. If it fails the card simply shows no sign-in line.
  useEffect(() => {
    if (!serverUrl) return;
    let live = true;
    void (async () => {
      try {
        const headers = await authHeaders.headers();
        const response = await fetch(appUrl(serverUrl, '/api/auth/options'), { headers });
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
  }, [serverUrl, authHeaders]);

  // P15: This phone's name and sign-in date. If the call fails the row is left out and the rest of the section stays.
  useEffect(() => {
    if (!serverUrl || !secret) return;
    let live = true;
    void (async () => {
      try {
        const headers = await authHeaders.headers();
        const response = await fetch(appUrl(serverUrl, '/api/auth/device-sessions'), {
          headers,
        });
        if (!response.ok) return;
        const body = (await response.json()) as { devices?: (ThisPhone & { current: boolean })[] };
        const row = Array.isArray(body.devices) ? body.devices.find((d) => d.current) : undefined;
        if (live && row)
          setThisPhone({ deviceName: row.deviceName, signedInLabel: row.signedInLabel });
      } catch {
        // Offline or not JSON: no This phone row.
      }
    })();
    return () => {
      live = false;
    };
  }, [serverUrl, secret, authHeaders]);

  // P15 › Your account: how many recordings others have shared with this person. A failed read leaves the count off.
  useEffect(() => {
    if (!serverUrl) return;
    let live = true;
    api
      .listShared()
      .then((page) => live && setSharedCount(page.counts.sharedWithMe))
      .catch((error: unknown) => {
        // A refused session goes through the same re-check the gate uses; anything else leaves the count off.
        if (error instanceof ApiFailure && error.kind === 'unauthorized') {
          void refreshMe(session, () => api.me());
        }
      });
    return () => {
      live = false;
    };
  }, [serverUrl, api, session]);

  if (!current) return null;

  async function signOut() {
    if (!current) return;
    setBusy(true);
    try {
      const headers = await authHeaders.headers();
      await fetch(appUrl(current.serverUrl, '/api/auth/device-sessions/current'), {
        method: 'DELETE',
        headers,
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
  const hairline = { borderTopColor: colors.edge, borderTopWidth: 1 };
  return (
    <View style={styles.stack}>
      <View
        style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}
        testID={settingsSectionTestIds.account}
      >
        <View style={styles.top}>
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
            {!via ? (
              <Text style={[styles.line, { color: colors.inkMuted }]}>
                {me.name ?? 'Signed in'} · {me.email}
              </Text>
            ) : null}
          </View>
          <View
            style={[styles.pill, { backgroundColor: pending ? colors.waitSoft : colors.okSoft }]}
          >
            <Text style={[styles.pillText, { color: pending ? colors.wait : colors.ok }]}>
              {pending ? 'Waiting for approval' : 'Connected'}
            </Text>
          </View>
        </View>
        {thisPhone ? (
          <View style={[styles.top, hairline]} testID={accountTestIds.thisPhone}>
            <View style={styles.grow}>
              <Text style={[styles.title, { color: colors.ink }]}>This phone</Text>
              <Text style={[styles.line, { color: colors.inkMuted }]}>
                {`Its own key since ${thisPhone.signedInLabel}.`}
                {method?.mode === 'proxy' ? " Uploads don't need the proxy's session." : ''}
              </Text>
            </View>
            <Text style={[styles.line, { color: colors.inkMuted }]}>{thisPhone.deviceName}</Text>
          </View>
        ) : null}
        <Pressable
          testID={accountTestIds.signOut}
          accessibilityRole="button"
          accessibilityLabel="Sign this phone out"
          accessibilityHint="Recordings still waiting to upload stay on the phone"
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={() => void signOut()}
          style={[styles.block, hairline]}
        >
          <Text style={[styles.title, { color: colors.danger }]}>Sign this phone out</Text>
          <Text style={[styles.line, { color: colors.inkMuted }]}>
            Recordings still waiting to upload stay on the phone
          </Text>
        </Pressable>
      </View>
      <View style={styles.group}>
        <Text style={[styles.header, { color: colors.inkMuted }]}>YOUR ACCOUNT</Text>
        <View style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
          <View
            style={styles.top}
            testID={accountTestIds.role}
            accessible
            accessibilityLabel={`Role, ${me.isAdmin ? 'Admin' : 'Member'}`}
          >
            <Text style={[styles.title, styles.grow, { color: colors.ink }]}>Role</Text>
            <Text style={[styles.line, { color: colors.inkMuted }]}>
              {me.isAdmin ? 'Admin' : 'Member'}
            </Text>
          </View>
          <Pressable
            testID={accountTestIds.shared}
            accessibilityRole="button"
            accessibilityLabel={
              sharedCount === null ? 'Shared with you' : `Shared with you, ${sharedCount}`
            }
            onPress={() => router.push('/?shared=1')}
            style={[styles.top, hairline]}
          >
            <Text style={[styles.title, styles.grow, { color: colors.ink }]}>Shared with you</Text>
            {sharedCount === null ? null : (
              <Text style={[styles.line, { color: colors.inkMuted }]}>{sharedCount}</Text>
            )}
            <Icon name="forward" color={colors.inkMuted} size={22} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 20 },
  group: { gap: 8 },
  header: { fontFamily: fonts.bold, fontSize: 14, letterSpacing: 1, paddingHorizontal: 4 },
  card: { borderWidth: 1, borderRadius: 20, overflow: 'hidden' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 20 },
  block: { padding: 20, gap: 4 },
  grow: { flex: 1, gap: 4 },
  title: { fontFamily: fonts.bold, fontSize: 18 },
  line: { fontFamily: fonts.regular, fontSize: 16 },
  pill: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  pillText: { fontFamily: fonts.semibold, fontSize: 14 },
});
