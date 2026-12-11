/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-modal, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import * as Device from 'expo-device';
import { useState, type FC } from 'react';
import {
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { voiceErrorCode } from '../../core/voice/voiceErrorCode';
import { ApiFailure } from '../../core/upload/RecordingsApi';
import type { VoiceConsentView } from '../../core/voice/types';
import { useServices } from '../../services/ServicesProvider';
import { fonts, Icon, useTheme } from '../../theme';

export interface ConsentSheetProps {
  consent: VoiceConsentView;
  onAgreed(consentId: string): void;
  onClose(): void;
}

const lines: Record<string, string> = {
  consent_incomplete: 'Tick the box and type your name to sign.',
  consent_outdated:
    'The consent text has changed. Close this and open it again to read the new text.',
  voice_profiles_off: 'Voice profiles are off on this server.',
};
const offlineLine = "Couldn't send. Check your connection and try again.";
const otherLine = "Couldn't sign. Try again.";

function failureLine(error: unknown): string {
  if (error instanceof ApiFailure && error.kind === 'offline') return offlineLine;
  const code = voiceErrorCode(error);
  return (code && lines[code]) || otherLine;
}

export const ConsentSheet: FC<ConsentSheetProps> = ({ consent, onAgreed, onClose }) => {
  const { voiceProfile } = useServices();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [ticked, setTicked] = useState(false);
  const [name, setName] = useState('');
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const signedName = name.trim();
  const ready = ticked && signedName.length > 0;

  const agree = async () => {
    if (!ready || sending) return;
    setSending(true);
    setFailure(null);
    try {
      const { consentId } = await voiceProfile.consent({
        version: consent.version,
        agreed: true,
        signedName,
        locale: Intl.DateTimeFormat().resolvedOptions().locale,
        client: Device.modelName ?? Device.deviceName ?? 'Phone',
      });
      onAgreed(consentId);
    } catch (error) {
      setFailure(failureLine(error));
    } finally {
      setSending(false);
    }
  };

  const link = (label: string, url: string) => (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      style={styles.link}
      onPress={() => void Linking.openURL(url)}
    >
      <Text style={[styles.linkText, { color: colors.signal }]}>{label}</Text>
    </Pressable>
  );

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop} testID="consent-sheet">
        <Pressable
          accessibilityLabel="Close"
          accessibilityRole="button"
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
        <View style={[styles.sheet, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
          <View style={[styles.grabber, { backgroundColor: colors.edgeStrong }]} />
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 16) }]}
          >
            <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
              {consent.title}
            </Text>
            {consent.paragraphs.map((paragraph) => (
              <Text key={paragraph} style={[styles.paragraph, { color: colors.ink }]}>
                {paragraph}
              </Text>
            ))}
            <View style={styles.links}>
              {link('Voice profiles and the law', consent.lawUrl)}
              {consent.policyUrl ? link('Retention policy', consent.policyUrl) : null}
            </View>

            <Pressable
              accessibilityRole="checkbox"
              accessibilityLabel={consent.tickLabel}
              accessibilityState={{ checked: ticked }}
              style={styles.tick}
              onPress={() => setTicked((on) => !on)}
            >
              <View
                style={[
                  styles.box,
                  {
                    borderColor: colors.edgeStrong,
                    backgroundColor: ticked ? colors.signal : 'transparent',
                  },
                ]}
              >
                {ticked ? <Icon name="check" color={colors.signalInk} size={16} /> : null}
              </View>
              <Text style={[styles.tickText, { color: colors.ink }]}>{consent.tickLabel}</Text>
            </Pressable>

            <Text style={[styles.signLabel, { color: colors.inkMuted }]}>{consent.signLabel}</Text>
            <TextInput
              accessibilityLabel={consent.signLabel}
              value={name}
              onChangeText={setName}
              autoCapitalize="words"
              autoCorrect={false}
              style={[styles.input, { color: colors.ink, borderColor: colors.edgeStrong }]}
            />

            {failure ? (
              <Text accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>
                {failure}
              </Text>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={consent.agreeLabel}
              accessibilityState={{ disabled: !ready || sending, busy: sending }}
              disabled={!ready || sending}
              style={[
                styles.agree,
                { backgroundColor: colors.signal, opacity: ready && !sending ? 1 : 0.5 },
              ]}
              onPress={() => void agree()}
            >
              <Text style={[styles.agreeText, { color: colors.signalInk }]}>
                {sending ? 'Signing…' : consent.agreeLabel}
              </Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={styles.notNow} onPress={onClose}>
              <Text style={[styles.notNowText, { color: colors.ink }]}>Not now</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    maxHeight: '90%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
  },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, marginTop: 10 },
  content: { padding: 20, gap: 12 },
  title: { fontFamily: fonts.bold, fontSize: 22 },
  paragraph: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 22 },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { fontFamily: fonts.semibold, fontSize: 16 },
  tick: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  box: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tickText: { flex: 1, fontFamily: fonts.regular, fontSize: 16 },
  signLabel: { fontFamily: fonts.semibold, fontSize: 13, textTransform: 'uppercase' },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    fontSize: 18,
    fontFamily: fonts.regular,
  },
  error: { fontFamily: fonts.medium, fontSize: 16 },
  agree: { minHeight: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  agreeText: { fontFamily: fonts.semibold, fontSize: 18 },
  notNow: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  notNowText: { fontFamily: fonts.semibold, fontSize: 16 },
});
