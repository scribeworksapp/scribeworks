import { consentParts } from '@scribeworks/core';
import * as Device from 'expo-device';
import { useState, type FC } from 'react';
import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { TickRow } from './TickRow';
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
  // The choice to be named in colleagues' recordings (W5); null when there is none to offer.
  shared: SharedVoiceView | null;
  onAgreed(consentId: string): void;
  onClose(): void;
}

const lines: Record<string, string> = {
  consent_incomplete: 'Tick the box and type your name to sign.',
  consent_outdated:
    'The consent text has changed. Close this and open it again to read the new text.',
  voice_profiles_off: 'Voice profiles are off on this server.',
  shared_matching_off: 'Shared matching is off on this server.',
};
const incompleteEveryone = 'Tick all three boxes and type your name to sign.';
const offlineLine = "Couldn't send. Check your connection and try again.";
const otherLine = "Couldn't sign. Try again.";

function failureLine(error: unknown, everyone: boolean): string {
  if (error instanceof ApiFailure && error.kind === 'offline') return offlineLine;
  const code = voiceErrorCode(error);
  if (everyone && code === 'consent_incomplete') return incompleteEveryone;
  return (code && lines[code]) || otherLine;
}

const bolded = (text: string, opening: boolean) =>
  consentParts(text, opening).map(({ text: part, bold }) =>
    bold ? (
      <Text key={part} style={styles.bold}>
        {part}
      </Text>
    ) : (
      part
    ),
  );

interface ChoiceProps {
  label: string;
  selected: boolean;
  onPress(): void;
}

const Choice: FC<ChoiceProps> = ({ label, selected, onPress }) => {
  const { colors } = useTheme();
  return (
    <Tappable
      shape="row"
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      haptic="selection"
      onPress={selected ? undefined : onPress}
      style={[
        styles.choice,
        {
          borderColor: selected ? colors.ink : colors.edge,
          backgroundColor: selected ? colors.panel : 'transparent',
        },
      ]}
    >
      <View
        style={[styles.radio, { borderColor: selected ? colors.signalText : colors.edgeStrong }]}
      >
        {selected ? <View style={[styles.dot, { backgroundColor: colors.signalText }]} /> : null}
      </View>
      <Text style={[type.body, styles.choiceText, { color: colors.ink }]}>{label}</Text>
    </Tappable>
  );
};

const wantsEveryone = (shared: SharedVoiceView | null) =>
  shared !== null &&
  (shared.state === 'everyone' || shared.state === 'paused' || shared.state === 'needs_consent');

export const ConsentSheet: FC<ConsentSheetProps> = ({ consent, shared, onAgreed, onClose }) => {
  const { voiceProfile } = useServices();
  const { colors } = useTheme();
  const [everyone, setEveryone] = useState(() => wantsEveryone(shared));
  const [ticked, setTicked] = useState(false);
  const [agreedShared, setAgreedShared] = useState(false);
  const [outside, setOutside] = useState(false);
  const [name, setName] = useState('');
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const signedName = name.trim();
  const ready = ticked && signedName.length > 0 && (!everyone || (agreedShared && outside));

  const choose = (toEveryone: boolean) => {
    setEveryone(toEveryone);
    setTicked(false);
    setAgreedShared(false);
    setOutside(false);
    setFailure(null);
  };
  const sharing = everyone && shared !== null ? shared.consent : null;
  const shown = sharing ?? consent;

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
        ...(sharing
          ? { shared: { version: sharing.version, agreed: true, livesOutside: true } }
          : {}),
      });
      onAgreed(consentId);
    } catch (error) {
      setFailure(failureLine(error, sharing !== null));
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
        {shared ? (
          <View accessibilityRole="radiogroup" style={styles.choices}>
            <Text
              {...chromeText}
              accessibilityRole="header"
              style={[type.body, styles.question, { color: colors.ink }]}
            >
              Where should ScribeWorks name you?
            </Text>
            <Choice label="My recordings only" selected={!everyone} onPress={() => choose(false)} />
            <Choice
              label="Everyone's recordings on this server"
              selected={everyone}
              onPress={() => choose(true)}
            />
          </View>
        ) : null}
        {sharing ? (
          <>
            <Text style={[type.body, { color: colors.ink }]}>
              {bolded(sharing.createIntro, true)}
            </Text>
            {sharing.paragraphs.map((paragraph) => (
              <Text key={paragraph} style={[type.body, { color: colors.ink }]}>
                {bolded(paragraph, false)}
              </Text>
            ))}
          </>
        ) : (
          consent.paragraphs.map((paragraph, index) => (
            <Text key={paragraph} style={[type.body, { color: colors.ink }]}>
              {bolded(paragraph, index === 0)}
            </Text>
          ))
        )}
        <View style={styles.links}>
          {link('Voice profiles and the law', shown.lawUrl)}
          {shown.policyUrl ? link('Retention policy', shown.policyUrl) : null}
        </View>

        {sharing ? (
          <>
            <TickRow
              label={consent.tickLabel}
              ticked={ticked}
              onToggle={() => setTicked((on) => !on)}
            />
            <TickRow
              label={sharing.tickLabel}
              ticked={agreedShared}
              onToggle={() => setAgreedShared((on) => !on)}
            />
            <TickRow
              label={sharing.residenceLabel}
              detail={sharing.residenceHelp}
              ticked={outside}
              onToggle={() => setOutside((on) => !on)}
            />
          </>
        ) : (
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
        )}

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
  choices: { gap: space.s },
  question: { fontFamily: fonts.bold },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    minHeight: 56,
    paddingHorizontal: space.l,
    borderWidth: 1,
    borderRadius: radius.card,
  },
  choiceText: { flex: 1, fontFamily: fonts.semibold },
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 12, height: 12, borderRadius: 6 },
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
