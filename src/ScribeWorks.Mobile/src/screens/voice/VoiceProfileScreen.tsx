/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { VoiceProfilePage } from '../../core/voice/types';
import { fonts, Icon, useTheme } from '../../theme';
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

  const confirmDelete = (current: VoiceProfilePage) =>
    Alert.alert('Delete your voice profile?', deleteQuestion(current), [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void remove() },
    ]);

  const heading = (text: string) => (
    <Text style={[styles.heading, { color: colors.ink }]}>{text}</Text>
  );
  const body = (text: string) => <Text style={[styles.body, { color: colors.ink }]}>{text}</Text>;
  const note = (text: string) => (
    <Text style={[styles.note, { color: colors.inkMuted }]}>{text}</Text>
  );
  const button = (label: string, onPress: () => void, danger = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.action, { borderColor: colors.edge, backgroundColor: colors.panel }]}
      onPress={onPress}
    >
      <Text style={[styles.actionText, { color: danger ? colors.danger : colors.ink }]}>
        {label}
      </Text>
      {danger ? null : <Icon name="forward" color={colors.inkMuted} size={22} />}
    </Pressable>
  );
  const link = (label: string, url: string) => (
    <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(url)}>
      <Text style={[styles.link, { color: colors.signal }]}>{label}</Text>
    </Pressable>
  );
  const startConsent = (label: string) => button(label, () => setConsenting(true));

  const content = (current: VoiceProfilePage) => {
    switch (current.state) {
      case 'ready':
        return (
          <>
            <View style={styles.header}>
              {heading('Your voice profile')}
              <View style={[styles.pill, { backgroundColor: colors.okSoft }]}>
                <Text style={[styles.pillText, { color: colors.ok }]}>On</Text>
              </View>
            </View>
            {current.profile ? (
              <View style={styles.facts}>
                {body(current.profile.madeLabel)}
                {body(current.profile.howLabel)}
                {body(current.profile.consentLabel)}
              </View>
            ) : null}
            {heading('Where it is')}
            <WhereItIs places={current.places} serverName={current.serverName} />
            {button('Test it', () => router.push('/voice-profile-read'))}
            {startConsent('Make it again')}
            {button('Delete my voice profile', () => confirmDelete(current), true)}
            {current.profile ? note(current.profile.expiresLabel) : null}
            {note("Kept in this phone's secure storage, not in backups.")}
          </>
        );
      case 'none':
        return (
          <>
            {heading('Your voice profile')}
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
                <Text style={[styles.cardTitle, { color: colors.danger }]}>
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
            {heading('Your voice profile')}
            {current.remakeLabel ? body(current.remakeLabel) : null}
            {startConsent('Make it again')}
          </>
        );
      case 'needs_consent':
        return (
          <>
            {heading('Your voice profile')}
            {current.reconsentLabel ? body(current.reconsentLabel) : null}
            {startConsent('Review and sign again')}
          </>
        );
    }
  };

  return (
    <ScrollView
      testID="voice-profile-screen"
      style={{ backgroundColor: colors.ground }}
      contentContainerStyle={styles.content}
    >
      {page === null && state === 'loading' ? note('Loading…') : null}
      {page === null && state === 'error' ? (
        <>
          <Text style={{ color: colors.danger }}>{error}</Text>
          {button('Try again', () => void reload())}
        </>
      ) : null}
      {page && state === 'error' ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
      {page ? content(page) : null}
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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heading: { fontFamily: fonts.bold, fontSize: 20 },
  facts: { gap: 4 },
  body: { fontFamily: fonts.regular, fontSize: 16 },
  note: { fontFamily: fonts.regular, fontSize: 15, paddingHorizontal: 4 },
  link: { fontFamily: fonts.semibold, fontSize: 16, paddingVertical: 4 },
  pill: { borderRadius: 16, paddingHorizontal: 14, paddingVertical: 6 },
  pillText: { fontFamily: fonts.bold, fontSize: 16 },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  actionText: { fontFamily: fonts.bold, fontSize: 16 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 4 },
  cardTitle: { fontFamily: fonts.bold, fontSize: 18 },
});
