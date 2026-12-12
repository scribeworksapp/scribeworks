import { useRouter } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { ApiFailure } from '../../../core/upload/RecordingsApi';
import { refreshMe } from '../../../session/refreshMe';
import { useServices } from '../../../services/ServicesProvider';
import {
  chromeText,
  ListRow,
  radius,
  SectionHeader,
  SettingsRow,
  size,
  space,
  Tappable,
  type,
  useTheme,
} from '../../../theme';
import { appUrl } from '../../../upload/appUrl';
import { SettingsAnchor } from '../../../settings/SettingsAnchor';
import type { SearchEntry, SectionModule } from '../../../settings/types';
import { settingsSectionTestIds } from '../../screenTestIds';

export const accountTestIds = {
  signOut: 'account-sign-out',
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
  // D15: the proxy's name and the email on one line, as the P6 mock-up draws it.
  if (method?.mode === 'proxy' && method.proxy) {
    return email ? `${method.proxy.name} · ${email}` : method.proxy.name;
  }
  if (method?.mode === 'google') return `Signed in with Google${who}`;
  return null;
}

// The server as people say it: its host, with no scheme and no path.
export function serverHost(serverUrl: string): string {
  return serverUrl.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/[/?#].*$/, '');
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
  const [thisPhone, setThisPhone] = useState<ThisPhone | 'failed' | null>(null);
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

  // P15: This phone's name and sign-in date. The row is drawn at once; if the call fails it says so and keeps its height.
  useEffect(() => {
    if (!serverUrl || !secret) return;
    let live = true;
    void (async () => {
      try {
        const headers = await authHeaders.headers();
        const response = await fetch(appUrl(serverUrl, '/api/auth/device-sessions'), {
          headers,
        });
        if (!response.ok) throw new Error('refused');
        const body = (await response.json()) as { devices?: (ThisPhone & { current: boolean })[] };
        const row = Array.isArray(body.devices) ? body.devices.find((d) => d.current) : undefined;
        if (live)
          setThisPhone(
            row ? { deviceName: row.deviceName, signedInLabel: row.signedInLabel } : 'failed',
          );
      } catch {
        if (live) setThisPhone('failed');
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
  const card = { backgroundColor: colors.panel, borderColor: colors.edge };
  const sharedLabel = sharedCount === null ? 'Shared with you' : `Shared with you, ${sharedCount}`;
  return (
    <View>
      <View style={[styles.card, card]} testID={settingsSectionTestIds.account}>
        <SettingsAnchor rowId="account.server">
          <SettingsRow
            title={serverHost(current.serverUrl)}
            description={via ?? `${me.name ?? 'Signed in'} · ${me.email}`}
            right={
              <View
                style={[
                  styles.pill,
                  { backgroundColor: pending ? colors.waitSoft : colors.okSoft },
                ]}
              >
                <Text
                  {...chromeText}
                  style={[type.caption, { color: pending ? colors.wait : colors.ok }]}
                >
                  {pending ? 'Waiting for approval' : 'Connected'}
                </Text>
              </View>
            }
          />
        </SettingsAnchor>
        <SettingsAnchor rowId="account.this-phone">
          <View style={hairline} testID={accountTestIds.thisPhone}>
            <SettingsRow
              title="This phone"
              description={
                thisPhone === 'failed'
                  ? "Couldn't load details"
                  : thisPhone
                    ? `Its own key since ${thisPhone.signedInLabel}.${
                        method?.mode === 'proxy' ? " Uploads don't need the proxy's session." : ''
                      }`
                    : '\u200b'
              }
              value={thisPhone && thisPhone !== 'failed' ? thisPhone.deviceName : undefined}
            />
          </View>
        </SettingsAnchor>
        <SettingsAnchor rowId="account.sign-out">
          <Tappable
            shape="row"
            testID={accountTestIds.signOut}
            accessibilityRole="button"
            accessibilityLabel="Sign this phone out"
            accessibilityHint="Waiting uploads stay on the phone"
            haptic="selection"
            busy={busy}
            onPress={() => void signOut()}
            style={[styles.signOut, hairline]}
            pressedStyle={{ backgroundColor: colors.edge }}
          >
            <View style={styles.signOutText}>
              <Text numberOfLines={1} style={[type.body, { color: colors.danger }]}>
                Sign this phone out
              </Text>
              <Text numberOfLines={1} style={[type.small, { color: colors.inkMuted }]}>
                Waiting uploads stay on the phone
              </Text>
            </View>
            {busy ? <ActivityIndicator size="small" color={colors.inkMuted} /> : null}
          </Tappable>
        </SettingsAnchor>
      </View>
      <SectionHeader label="Your account" />
      <View style={[styles.card, card]}>
        <SettingsAnchor rowId="account.role">
          <View
            testID={accountTestIds.role}
            accessible
            accessibilityLabel={`Role, ${me.isAdmin ? 'Admin' : 'Member'}`}
          >
            <ListRow title="Role" value={me.isAdmin ? 'Admin' : 'Member'} />
          </View>
        </SettingsAnchor>
        <SettingsAnchor rowId="account.shared">
          <Tappable
            shape="row"
            testID={accountTestIds.shared}
            accessibilityRole="button"
            accessibilityLabel={sharedLabel}
            onPress={() => router.push('/?shared=1')}
            style={hairline}
            pressedStyle={{ backgroundColor: colors.edge }}
          >
            <ListRow
              title="Shared with you"
              value={sharedCount === null ? undefined : String(sharedCount)}
              chevron
            />
          </Tappable>
        </SettingsAnchor>
      </View>
    </View>
  );
}

const search: readonly SearchEntry[] = [
  {
    rowId: 'account.server',
    title: 'Server',
    description: 'The server this phone uploads to and who is signed in',
    keywords: ['host', 'connected', 'signed in', 'google'],
  },
  {
    rowId: 'account.this-phone',
    title: 'This phone',
    description: 'Its own key and when it signed in',
    keywords: ['device', 'session'],
  },
  {
    rowId: 'account.sign-out',
    title: 'Sign this phone out',
    description: 'Waiting uploads stay on the phone',
    keywords: ['log out', 'logout', 'sign out'],
  },
  { rowId: 'account.role', title: 'Role', keywords: ['admin', 'member'] },
  { rowId: 'account.shared', title: 'Shared with you', keywords: ['shared', 'recordings'] },
];

export const section: SectionModule = { Component: AccountSection, search };

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  pill: { borderRadius: radius.pill, paddingHorizontal: space.m, paddingVertical: space.xs },
  signOut: {
    height: size.settingsRow,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: space.l,
  },
  signOutText: { flex: 1, justifyContent: 'center' },
});
