import { consentParts } from '@scribeworks/core';
import * as Device from 'expo-device';
import { useState, type FC } from 'react';
import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { voiceErrorCode } from '../../core/voice/voiceErrorCode';
import { ApiFailure } from '../../core/upload/RecordingsApi';
import type { SharedVoiceView, VoiceConsentView } from '../../core/voice/types';
import { useServices } from '../../services/ServicesProvider';
import {
  BottomSheet,
  Button,
  chromeText,
  fonts,
  Icon,
  radius,
  space,
  Tappable,
  type,
  useTheme,
} from '../../theme';

export interface ConsentSheetProps {
  consent: VoiceConsentView;
  // The choice to be named in colleagues' recordings; null when there is none to offer. Not used here yet.
  shared: SharedVoiceView | null;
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
      testID="consent-sheet"
    >
      <View style={styles.content}>
        {consent.paragraphs.map((paragraph, index) => (
          <Text key={paragraph} style={[type.body, { color: colors.ink }]}>
            {consentParts(paragraph, index === 0).map(({ text, bold }) =>
              bold ? (
                <Text key={text} style={styles.bold}>
                  {text}
                </Text>
              ) : (
                text
              ),
            )}
          </Text>
        ))}
        <View style={styles.links}>
          {link('Voice profiles and the law', consent.lawUrl)}
          {consent.policyUrl ? link('Retention policy', consent.policyUrl) : null}
        </View>

        <Tappable
          shape="row"
          accessibilityRole="checkbox"
          accessibilityLabel={consent.tickLabel}
          accessibilityState={{ checked: ticked }}
          style={styles.tick}
          onPress={() => setTicked((on) => !on)}
          haptic="selection"
        >
          <View
            style={[
              styles.box,
              {
                borderColor: ticked ? colors.ink : colors.edgeStrong,
                backgroundColor: ticked ? colors.ink : 'transparent',
              },
            ]}
          >
            {ticked ? <Icon name="check" color={colors.ground} size={16} /> : null}
          </View>
          <Text style={[type.body, styles.tickText, { color: colors.ink }]}>
            {consent.tickLabel}
          </Text>
        </Tappable>

        <Text {...chromeText} style={[type.caption, styles.signLabel, { color: colors.inkMuted }]}>
          {consent.signLabel}
        </Text>
        <BottomSheetTextInput
          accessibilityLabel={consent.signLabel}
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

        <Button
          variant="primary"
          label={consent.agreeLabel}
          busy={sending}
          disabled={!ready}
          onPress={() => void agree()}
        />
        <Button variant="secondary" label="Not now" onPress={onClose} />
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
  tick: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 48 },
  box: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tickText: { flex: 1 },
  signLabel: { textTransform: 'uppercase' },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: radius.control,
    paddingHorizontal: space.l,
    fontFamily: fonts.regular,
  },
});
