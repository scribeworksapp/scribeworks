import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { VoiceProfilePage } from '../../core/voice/types';
import {
  Button,
  chromeText,
  fonts,
  ListRow,
  radius,
  space,
  Tappable,
  type,
  useTheme,
} from '../../theme';
import { ConsentSheet } from './ConsentSheet';
import { GoBackSheet } from './GoBackSheet';
import { SharedConsentSheet } from './SharedConsentSheet';
import { WhereNamed } from './WhereNamed';
import { WhereItIs } from './profile/WhereItIs';
import { useVoiceProfile } from './useVoiceProfile';
import { VoiceNotice } from './VoiceNotice';

// W6's question, with N the phones that hold a copy now.
function deleteQuestion(page: VoiceProfilePage): string {
  const phones = page.places.filter((p) => p.kind === 'phone' && p.holdsCopy).length;
  const where =
    phones === 0
      ? ''
      : phones === 1
        ? ' and from your 1 phone at its next sync'
        : ` and from your ${phones} phones at their next sync`;
  return `Deletes it from the server now${where}. Names already in transcripts stay.`;
}

// The server's expiry label ends with the law page's name, which the web links and P5 leaves out.
const expiryLine = (label: string) => label.replace(/ · Voice profiles and the law$/, '.');

// P5 (laid out as P14) and its states: one view per `VoiceProfilePage.state`. The words come from the server as given.
export function VoiceProfileScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { page, state, error, reload, remove, signShared, ownOnly, removeOrThrow } =
    useVoiceProfile();
  const [consenting, setConsenting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [sheet, setSheet] = useState<'sign' | 'own-only' | 'delete' | null>(null);
  const deletingNow = useRef(false);

  const deleteProfile = async () => {
    if (deletingNow.current) return;
    deletingNow.current = true;
    setDeleting(true);
    try {
      await remove();
    } finally {
      deletingNow.current = false;
      setDeleting(false);
    }
  };

  // With a match standing, the question needs the remove-my-name tick, which the native alert can't draw.
  const confirmDelete = (current: VoiceProfilePage) =>
    current.shared?.named
      ? setSheet('delete')
      : Alert.alert('Delete your voice profile?', deleteQuestion(current), [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete', style: 'destructive', onPress: () => void deleteProfile() },
        ]);

  const section = (text: string) => (
    <Text
      {...chromeText}
      accessibilityRole="header"
      style={[type.caption, styles.section, { color: colors.inkMuted }]}
    >
      {text}
    </Text>
  );
  const body = (text: string) => <Text style={[type.body, { color: colors.ink }]}>{text}</Text>;
  const note = (text: string) => (
    <Text style={[type.small, styles.note, { color: colors.inkMuted }]}>{text}</Text>
  );
  const meta = (text: string) => (
    <Text style={[type.small, { color: colors.inkMuted }]}>{text}</Text>
  );
  const link = (label: string, url: string) => (
    <Tappable
      shape="row"
      accessibilityRole="link"
      style={styles.link}
      onPress={() => void Linking.openURL(url)}
    >
      <Text style={[type.body, { color: colors.signalText, fontFamily: fonts.semibold }]}>
        {label}
      </Text>
    </Tappable>
  );
  const startConsent = () => setConsenting(true);
  const divider = { borderTopWidth: 1, borderTopColor: colors.edge };
  const whereItIs = (current: VoiceProfilePage) =>
    current.places.length > 0 ? (
      <>
        {section('Where it is')}
        <WhereItIs places={current.places} serverName={current.serverName} />
      </>
    ) : null;

  const content = (current: VoiceProfilePage) => {
    switch (current.state) {
      case 'ready':
        return (
          <>
            <View style={styles.header}>
              <View style={[styles.pill, { backgroundColor: colors.okSoft }]}>
                <Text {...chromeText} style={[type.caption, { color: colors.ok }]}>
                  On
                </Text>
              </View>
              {current.profile ? (
                <>
                  {meta(current.profile.madeLabel)}
                  {meta('·')}
                  {meta(current.profile.howLabel)}
                </>
              ) : null}
            </View>
            {current.profile ? meta(current.profile.consentLabel) : null}
            {current.shared ? (
              <WhereNamed
                shared={current.shared}
                onEveryone={() => setSheet('sign')}
                onOwnOnly={() => setSheet('own-only')}
              />
            ) : null}
            {whereItIs(current)}
            {section('Actions')}
            <View
              style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}
            >
              <ListRow
                title="Test it"
                detail="Say a sentence and see the match"
                chevron
                onPress={() => router.push('/voice-profile-read')}
              />
              <View style={divider}>
                <ListRow
                  title="Make it again"
                  detail="Read the three parts again"
                  chevron
                  onPress={startConsent}
                />
              </View>
              <View style={divider}>
                <ListRow
                  title="Delete my voice profile"
                  detail="From the server now, phones at next sync"
                  tone="danger"
                  busy={deleting}
                  onPress={() => confirmDelete(current)}
                />
              </View>
            </View>
            {note(
              [
                current.profile ? expiryLine(current.profile.expiresLabel) : null,
                "Kept in this phone's secure storage, and removed when you sign out, after 30 days without a sync, or if you reinstall the app.",
              ]
                .filter(Boolean)
                .join(' '),
            )}
          </>
        );
      case 'none':
        return (
          <>
            {body('A voice profile lets ScribeWorks label you as You in your own recordings.')}
            {body(
              "It isn't a recording of you. It's never used to sign you in, and it never labels anyone else.",
            )}
            <Button variant="secondary" label="Create my voice profile" onPress={startConsent} />
            {note(current.retentionLabel)}
            {link('Voice profiles and the law', current.consent.lawUrl)}
            {current.consent.policyUrl
              ? link('Retention policy of this server', current.consent.policyUrl)
              : null}
          </>
        );
      case 'off':
        return current.deletedLabel ? (
          <VoiceNotice
            tone="neutral"
            icon="lock"
            title="Your voice profile was deleted"
            line={current.deletedLabel}
          />
        ) : (
          <VoiceNotice tone="neutral" icon="lock" title={current.offLabel ?? ''} />
        );
      case 'needs_remake':
        return (
          <>
            <VoiceNotice
              tone="wait"
              icon="refresh"
              title="Make your profile again"
              line={current.remakeLabel}
              action={{ label: 'Make it again', onPress: startConsent }}
            />
            {whereItIs(current)}
          </>
        );
      case 'needs_consent':
        return (
          <>
            <VoiceNotice
              tone="wait"
              icon="warning"
              title={current.reconsentLabel ?? ''}
              action={{ label: 'Review and sign again', onPress: startConsent }}
            />
            {whereItIs(current)}
          </>
        );
      case 'unknown':
        return body('This needs a newer version of the app.');
    }
  };

  return (
    <View style={styles.root}>
      <ScrollView
        testID="voice-profile-screen"
        style={{ backgroundColor: colors.ground }}
        contentContainerStyle={styles.content}
      >
        {page === null && state === 'loading' ? note('Loading…') : null}
        {page === null && state === 'error' ? (
          <>
            <Text style={[type.body, { color: colors.danger }]}>{error}</Text>
            <Button variant="secondary" label="Try again" onPress={() => void reload()} />
          </>
        ) : null}
        {page && state === 'error' ? (
          <Text style={[type.body, { color: colors.danger }]}>{error}</Text>
        ) : null}
        {page ? content(page) : null}
      </ScrollView>
      {page && consenting ? (
        <ConsentSheet
          consent={page.consent}
          shared={page.shared}
          onAgreed={(consentId) => {
            setConsenting(false);
            router.push(`/voice-profile-read?consentId=${encodeURIComponent(consentId)}`);
          }}
          onClose={() => setConsenting(false)}
        />
      ) : null}
      {page?.shared && sheet === 'sign' ? (
        <SharedConsentSheet
          consent={page.shared.consent}
          onSign={async (request) => {
            await signShared(request);
            setSheet(null);
          }}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {page && sheet === 'own-only' ? (
        <GoBackSheet
          kind="own-only"
          named={page.shared?.named ?? null}
          onConfirm={async (removeNames) => {
            await ownOnly(removeNames);
            setSheet(null);
          }}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {page && sheet === 'delete' ? (
        <GoBackSheet
          kind="delete"
          named={page.shared?.named ?? null}
          deleteLine={deleteQuestion(page)}
          onConfirm={async (removeNames) => {
            await removeOrThrow(removeNames);
            setSheet(null);
          }}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: space.edge, gap: space.m },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s },
  note: { paddingHorizontal: space.xs },
  section: {
    paddingHorizontal: space.xs,
    paddingTop: space.s,
    textTransform: 'uppercase',
  },
  link: { minHeight: 44, justifyContent: 'center' },
  pill: { borderRadius: radius.pill, paddingHorizontal: space.s, paddingVertical: space.xs },
  card: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
});
