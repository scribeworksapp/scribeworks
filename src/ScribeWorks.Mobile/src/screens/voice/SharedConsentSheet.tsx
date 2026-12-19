import { consentParts } from '@scribeworks/core';
import * as Device from 'expo-device';
import { useRef, useState, type FC } from 'react';
import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { ApiFailure } from '../../core/upload/RecordingsApi';
import type { SharedConsentRequest, SharedConsentView } from '../../core/voice/types';
import { voiceErrorCode } from '../../core/voice/voiceErrorCode';
import {
  BottomSheet,
  Button,
  chromeText,
  fonts,
  radius,
  space,
  Tappable,
  type,
  useTheme,
} from '../../theme';
import { TickRow } from './TickRow';

export interface SharedConsentSheetProps {
  consent: SharedConsentView;
  // Sends the signature; rejects with the failure, which the sheet shows.
  onSign(request: SharedConsentRequest): Promise<void>;
  onClose(): void;
}

const lines: Record<string, string> = {
  consent_incomplete: 'Tick both boxes and type your name to sign.',
  consent_outdated:
    'The consent text has changed. Close this and open it again to read the new text.',
  voice_profiles_off: 'Voice profiles are off on this server.',
  shared_matching_off: 'Shared matching is off on this server.',
  no_profile: 'Your voice profile is not ready yet.',
};
const offlineLine = "Couldn't send. Check your connection and try again.";
const otherLine = "Couldn't sign. Try again.";

function failureLine(error: unknown): string {
  if (error instanceof ApiFailure && error.kind === 'offline') return offlineLine;
  const code = voiceErrorCode(error);
  return (code && lines[code]) || otherLine;
}

const bolded = (text: string, first: boolean) =>
  consentParts(text, first).map(({ text: part, bold }) =>
    bold ? (
      <Text key={part} style={styles.bold}>
        {part}
      </Text>
    ) : (
      part
    ),
  );

// P2: signing for being named in colleagues' recordings, in the server's words.
export const SharedConsentSheet: FC<SharedConsentSheetProps> = ({ consent, onSign, onClose }) => {
  const { colors } = useTheme();
  const [agreed, setAgreed] = useState(false);
  const [outside, setOutside] = useState(false);
  const [name, setName] = useState('');
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const sendingNow = useRef(false);

  const signedName = name.trim();
  const ready = agreed && outside && signedName.length > 0;

  const sign = async () => {
    if (!ready || sendingNow.current) return;
    sendingNow.current = true;
    setSending(true);
    setFailure(null);
    try {
      await onSign({
        version: consent.version,
        agreed: true,
        livesOutside: true,
        signedName,
        locale: Intl.DateTimeFormat().resolvedOptions().locale,
        client: Device.modelName ?? Device.deviceName ?? 'Phone',
      });
    } catch (error) {
      setFailure(failureLine(error));
    } finally {
      sendingNow.current = false;
      setSending(false);
    }
  };

  const link = (label: string, url: string) => (
    <Tappable
      shape="row"
      accessibilityRole="link"
      accessibilityLabel={label}
      style={styles.link}
      onPress={() => void Linking.openURL(url)}
    >
      <Text {...chromeText} style={[type.body, styles.linkText, { color: colors.signalText }]}>
        {label}
      </Text>
    </Tappable>
  );

  return (
    <BottomSheet
      open
      onClose={onClose}
      title={consent.title}
      scroll
      keyboard
      testID="shared-consent-sheet"
    >
      <View style={styles.content}>
        <Text style={[type.body, { color: colors.ink }]}>{bolded(consent.intro, true)}</Text>
        {consent.paragraphs.map((paragraph) => (
          <Text key={paragraph} style={[type.body, { color: colors.ink }]}>
            {bolded(paragraph, false)}
          </Text>
        ))}
        <View style={styles.links}>
          {link('Voice profiles and the law', consent.lawUrl)}
          {consent.policyUrl ? link('Retention policy', consent.policyUrl) : null}
        </View>

        <TickRow
          label={consent.tickLabel}
          ticked={agreed}
          onToggle={() => setAgreed((on) => !on)}
        />
        <TickRow
          label={consent.residenceLabel}
          ticked={outside}
          onToggle={() => setOutside((on) => !on)}
        />

        <BottomSheetTextInput
          accessibilityLabel={consent.signLabel}
          placeholder={consent.signLabel}
          placeholderTextColor={colors.inkMuted}
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
          autoCorrect={false}
          style={[type.body, styles.input, { color: colors.ink, borderColor: colors.edgeStrong }]}
        />

        {failure ? (
          <Text accessibilityRole="alert" style={[type.body, { color: colors.danger }]}>
            {failure}
          </Text>
        ) : null}

        <View style={styles.buttons}>
          <View style={styles.button}>
            <Button variant="secondary" label="Not now" onPress={onClose} />
          </View>
          <View style={styles.button}>
            <Button
              variant="primary"
              label={consent.agreeLabel}
              busy={sending}
              disabled={!ready}
              onPress={() => void sign()}
            />
          </View>
        </View>
      </View>
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.edge, gap: space.m },
  bold: { fontFamily: fonts.bold },
  links: { alignItems: 'flex-start' },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { fontFamily: fonts.semibold },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: radius.control,
    paddingHorizontal: space.l,
    fontFamily: fonts.regular,
  },
  buttons: { flexDirection: 'row', gap: space.m },
  button: { flex: 1 },
});
