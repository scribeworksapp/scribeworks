import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { VoiceProfilePage } from '../../core/voice/types';
import { Button, chromeText, fonts, space, Tappable, type, useTheme } from '../../theme';
import { ConsentSheet } from './ConsentSheet';
import { WhereItIs } from './profile/WhereItIs';
import { useVoiceProfile } from './useVoiceProfile';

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

// P5 and its states: one view per `VoiceProfilePage.state`. The words come from the server as given.
export function VoiceProfileScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { page, state, error, reload, remove } = useVoiceProfile();
  const [consenting, setConsenting] = useState(false);
  const [deleting, setDeleting] = useState(false);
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

  const confirmDelete = (current: VoiceProfilePage) =>
    Alert.alert('Delete your voice profile?', deleteQuestion(current), [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void deleteProfile() },
    ]);

  const heading = (text: string) => (
    <Text accessibilityRole="header" style={[type.title, { color: colors.ink }]}>
      {text}
    </Text>
  );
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
  const button = (
    label: string,
    onPress: () => void,
    variant: 'secondary' | 'danger' = 'secondary',
    busy = false,
  ) => <Button label={label} variant={variant} busy={busy} onPress={onPress} />;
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
  const startConsent = (label: string) => button(label, () => setConsenting(true));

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
              {current.profile ? body(current.profile.madeLabel) : null}
            </View>
            {current.profile ? (
              <View style={styles.facts}>
                {body(current.profile.howLabel)}
                {body(current.profile.consentLabel)}
              </View>
            ) : null}
            {section('Where it is')}
            <WhereItIs places={current.places} serverName={current.serverName} />
            {button('Test it', () => router.push('/voice-profile-read'))}
            {startConsent('Make it again')}
            {button('Delete my voice profile', () => confirmDelete(current), 'danger', deleting)}
            {current.profile ? note(current.profile.expiresLabel) : null}
            {note("Kept in this phone's secure storage, not in backups.")}
          </>
        );
      case 'none':
        return (
          <>
            {body('A voice profile lets ScribeWorks label you as You in your own recordings.')}
            {body(
              "It isn't a recording of you. It's never used to sign you in, and it never labels anyone else.",
            )}
            {startConsent('Create my voice profile')}
            {note(current.retentionLabel)}
            {link('Voice profiles and the law', current.consent.lawUrl)}
            {current.consent.policyUrl
              ? link('Retention policy of this server', current.consent.policyUrl)
              : null}
          </>
        );
      case 'off':
        return (
          <>
            {heading('Voice profiles are off on this server')}
            {current.offLabel ? body(current.offLabel) : null}
            {current.deletedLabel ? (
              <View
                style={[
                  styles.card,
                  { backgroundColor: colors.dangerSoft, borderColor: colors.edge },
                ]}
              >
                <Text style={[type.title, { color: colors.danger }]}>
                  Your voice profile was deleted
                </Text>
                {body(current.deletedLabel)}
              </View>
            ) : null}
          </>
        );
      case 'needs_remake':
        return (
          <>
            {current.remakeLabel ? body(current.remakeLabel) : null}
            {startConsent('Make it again')}
          </>
        );
      case 'needs_consent':
        return (
          <>
            {current.reconsentLabel ? body(current.reconsentLabel) : null}
            {startConsent('Review and sign again')}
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
            {button('Try again', () => void reload())}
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
          onAgreed={(consentId) => {
            setConsenting(false);
            router.push(`/voice-profile-read?consentId=${encodeURIComponent(consentId)}`);
          }}
          onClose={() => setConsenting(false)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: space.edge, gap: space.m },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  facts: { gap: space.xs },
  note: { paddingHorizontal: space.xs },
  section: {
    paddingHorizontal: space.xs,
    paddingTop: space.s,
    textTransform: 'uppercase',
  },
  link: { minHeight: 44, justifyContent: 'center' },
  pill: { borderRadius: 999, paddingHorizontal: space.m, paddingVertical: space.xs },
  card: { borderWidth: 1, borderRadius: 12, padding: space.l, gap: space.xs },
});
