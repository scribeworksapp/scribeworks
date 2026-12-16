import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  AdminSetupError,
  type SignUpRequest,
  type SignUpSettings,
} from '../../../core/admin/AdminSetupApi';
import { whoCanJoinApplies } from '../../../core/admin/readAdmin';
import { isPublicEmailDomain } from '../../../core/admin/publicEmailDomains';
import { useServices } from '../../../services/ServicesProvider';
import { SettingsAnchor } from '../../../settings/SettingsAnchor';
import {
  sectionTestId,
  type SearchEntry,
  type SectionModule,
  type SectionProps,
} from '../../../settings/types';
import { IconButton, radius, SettingsRow, space, type, useTheme, useToast } from '../../../theme';
import { AddDomainSheet } from '../AddDomainSheet';

type Mode = SignUpRequest['mode'];

const pickFirst = 'Pick who can join first.';

// What to save: null while the server's mode is one this build doesn't know, so saving needs a pick.
function requestOf(view: SignUpSettings): SignUpRequest | null {
  return view.mode === 'unknown' ? null : { mode: view.mode, allowedDomains: view.allowedDomains };
}

const approveText = 'Anyone can sign in with Google, then waits until you approve them';
const inviteText =
  'Send invites from People in the web app. Only people with an invite link, or an address at an allowed domain, can join.';
const domainsText = 'People at these domains join straight away, without an invite or approval';
const lockedText = "Set by the server's environment";

function Radio({ on, testID }: { on: boolean; testID: string }) {
  const { colors } = useTheme();
  return (
    <View
      testID={testID}
      style={[styles.radio, { borderColor: on ? colors.signal : colors.edgeStrong }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {on ? <View style={[styles.dot, { backgroundColor: colors.signal }]} /> : null}
    </View>
  );
}

// The admin's own email domain, offered as a suggestion in the first-run step. Never a public one such as gmail.com.
function useOwnDomain(): string | null {
  const { session } = useServices();
  const current = useSyncExternalStore(session.subscribe, session.get);
  const domain = current?.me.email?.split('@')[1]?.trim().toLowerCase();
  return domain && !isPublicEmailDomain(domain) ? domain : null;
}

// Settings > Account & server > Who can join (P11), for admins: the sign-up choice and the allowed domains. In Settings
// each change saves at once. In the first-run step the changes are held and the step's Next saves them in one call.
export function WhoCanJoinSection({ step }: SectionProps) {
  const { colors } = useTheme();
  const { adminSetup } = useServices();
  const toast = useToast();
  const ownDomain = useOwnDomain();
  const [view, setView] = useState<SignUpSettings | null>(null);
  const [sheet, setSheet] = useState(false);
  const [saving, setSaving] = useState(false);
  const firstRun = step?.mode === 'first';

  useEffect(() => {
    let live = true;
    adminSetup.signUp().then(
      (value) => live && setView(value),
      () => live && toast.show("Couldn't load who can join. Try again.", { tone: 'error' }),
    );
    return () => {
      live = false;
    };
  }, [adminSetup]);

  // Saves the change at once, optimistically. A failure puts the last saved values back and says so.
  const change = async (next: SignUpSettings) => {
    if (!view) return;
    if (firstRun) {
      setView(next);
      return;
    }
    const request = requestOf(next);
    if (!request) {
      toast.show(pickFirst, { tone: 'error' });
      return;
    }
    const before = view;
    setView(next);
    try {
      setView(await adminSetup.setSignUp(request));
    } catch (e) {
      setView(before);
      if (!(e instanceof AdminSetupError && e.code === 'invalid_domain')) {
        toast.show("Couldn't save that. Try again.", { tone: 'error' });
      }
      throw e;
    }
  };

  // The step's Next: one call with the choice and the domains the admin added, then on to the next step.
  const saveRef = useRef<() => Promise<void>>(async () => undefined);
  saveRef.current = async () => {
    if (!view) return;
    const request = requestOf(view);
    if (!request) {
      toast.show(pickFirst, { tone: 'error' });
      return;
    }
    setSaving(true);
    try {
      await adminSetup.setSignUp(request);
    } catch {
      setSaving(false);
      toast.show("Couldn't save that. Try again.", { tone: 'error' });
      return;
    }
    setSaving(false);
    step?.next();
  };

  // step.setPrimary can change every render, so the effect holds it in a ref and runs only when the button changes.
  const setPrimary = useRef(step?.setPrimary);
  setPrimary.current = step?.setPrimary;
  const takesButton = firstRun && view !== null;
  useEffect(() => {
    if (!takesButton) return;
    setPrimary.current?.({ label: 'Next', busy: saving, onPress: () => void saveRef.current() });
    return () => setPrimary.current?.(null);
  }, [takesButton, saving]);

  if (!view) return <View testID={sectionTestId('who-can-join')} />;

  const choices: { mode: Mode; title: string; description: string; rowId: string }[] = [
    {
      mode: 'approval',
      title: 'People you approve',
      description: approveText,
      rowId: 'who-can-join.approve',
    },
    {
      mode: 'invite_only',
      title: 'Only people you invite',
      description: inviteText,
      rowId: 'who-can-join.invite',
    },
  ];
  const card = [styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }];
  const divider = [styles.divider, { borderColor: colors.edge }];
  const suggest =
    firstRun && !view.domainsLocked && view.allowedDomains.length === 0 ? ownDomain : null;

  return (
    <View style={styles.group} testID={sectionTestId('who-can-join')}>
      <View style={card}>
        {choices.map((c, i) => (
          <SettingsAnchor key={c.mode} rowId={c.rowId}>
            <View style={i > 0 ? divider : undefined}>
              <SettingsRow
                title={c.title}
                description={c.description}
                wrapDescription
                disabled={view.modeLocked}
                onPress={() => void change({ ...view, mode: c.mode }).catch(() => undefined)}
                right={
                  <Radio
                    on={view.mode === c.mode}
                    testID={`radio-${c.mode}-${view.mode === c.mode ? 'on' : 'off'}`}
                  />
                }
              />
            </View>
          </SettingsAnchor>
        ))}
      </View>
      {view.modeLocked ? (
        <Text style={[type.small, styles.note, { color: colors.inkMuted }]}>{lockedText}</Text>
      ) : null}

      <SettingsAnchor rowId="who-can-join.domains">
        <View style={styles.domains}>
          <Text style={[type.small, styles.note, { color: colors.inkMuted }]}>Allowed domains</Text>
          <Text style={[type.small, styles.note, { color: colors.inkMuted }]}>{domainsText}</Text>
          <View style={card}>
            {view.allowedDomains.map((domain, i) => (
              <View key={domain} style={i > 0 ? divider : undefined}>
                <SettingsRow
                  title={domain}
                  right={
                    view.domainsLocked ? undefined : (
                      <IconButton
                        icon="close"
                        accessibilityLabel={`Remove ${domain}`}
                        onPress={() =>
                          void change({
                            ...view,
                            allowedDomains: view.allowedDomains.filter((d) => d !== domain),
                          }).catch(() => undefined)
                        }
                      />
                    )
                  }
                />
              </View>
            ))}
            {suggest ? (
              <View style={view.allowedDomains.length > 0 ? divider : undefined}>
                <SettingsRow
                  title={`Add ${suggest}`}
                  description="From your own address"
                  onPress={() =>
                    void change({ ...view, allowedDomains: [...view.allowedDomains, suggest] })
                  }
                />
              </View>
            ) : null}
            {view.domainsLocked ? null : (
              <View style={view.allowedDomains.length > 0 || suggest ? divider : undefined}>
                <SettingsRow title="Add a domain" onPress={() => setSheet(true)} />
              </View>
            )}
          </View>
          {view.domainsLocked ? (
            <Text style={[type.small, styles.note, { color: colors.inkMuted }]}>{lockedText}</Text>
          ) : null}
        </View>
      </SettingsAnchor>

      <AddDomainSheet
        open={sheet}
        onClose={() => setSheet(false)}
        onSave={async (domain) => {
          if (view.allowedDomains.includes(domain)) return;
          // With a mode this build doesn't know nothing can be saved: keep the sheet open and the domain typed.
          if (!firstRun && !requestOf(view)) throw new Error(pickFirst);
          try {
            await change({ ...view, allowedDomains: [...view.allowedDomains, domain] });
          } catch (e) {
            if (e instanceof AdminSetupError && e.code === 'invalid_domain') {
              throw new Error('That is not a domain. Use a name like example.com.', { cause: e });
            }
            throw new Error("Couldn't save that. Try again.", { cause: e });
          }
        }}
      />
    </View>
  );
}

// Admins see this when the server signs in with Google (D26); with a proxy the proxy decides who joins.
function useVisible(): boolean {
  const { session, adminSetup } = useServices();
  const current = useSyncExternalStore(session.subscribe, session.get);
  const isAdmin = current?.me.isAdmin ?? false;
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!isAdmin) {
      setShow(false);
      return;
    }
    let live = true;
    adminSetup.setup().then(
      (view) => live && setShow(whoCanJoinApplies(view.whoCanJoin)),
      () => live && setShow(false),
    );
    return () => {
      live = false;
    };
  }, [isAdmin, adminSetup]);
  return show;
}

const search: readonly SearchEntry[] = [
  {
    rowId: 'who-can-join.approve',
    title: 'People you approve',
    description: approveText,
    keywords: ['sign-up', 'join', 'google', 'approval'],
  },
  {
    rowId: 'who-can-join.invite',
    title: 'Only people you invite',
    description: inviteText,
    keywords: ['sign-up', 'join', 'invite only'],
  },
  {
    rowId: 'who-can-join.domains',
    title: 'Allowed domains',
    description: domainsText,
    keywords: ['domain', 'email', 'sign-up'],
  },
];

export const section: SectionModule = { Component: WhoCanJoinSection, search, useVisible };

const styles = StyleSheet.create({
  group: { gap: space.s },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, overflow: 'hidden' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
  domains: { gap: space.xs, paddingTop: space.m },
  note: { paddingHorizontal: space.xs },
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 12, height: 12, borderRadius: 6 },
});
