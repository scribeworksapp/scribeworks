import { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import type { SpeechModelOption } from '../../../../core/transcription/TranscriptionApi';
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
} from '../../../../theme';
import {
  askAgainNote,
  consentBody,
  consentFailure,
  consentSend,
  consentTitle,
  policyLabel,
  providerLabel,
  useServerModel,
} from './serverPicker';

export interface CloudConsentSheetProps {
  open: boolean;
  onClose: () => void;
  // The cloud model the person picked, and the server that sends the audio on.
  model: SpeechModelOption;
  serverHost: string;
  // "Send to <provider>": records consent for that provider. A rejection keeps the sheet open with the reason.
  onAgree: () => Promise<void>;
  // "Use a server model": closes and keeps the person on a model that runs on the server. Left out when the server offers
  // none, so there is no button that leads nowhere.
  onUseServerModel?: () => void;
}

// Asked once before the first recording uses a cloud speech model, and again if the provider changes. It makes no promise
// that the provider keeps nothing: that takes a contract the provider doesn't give everyone.
export function CloudConsentSheet({
  open,
  onClose,
  model,
  onAgree,
  onUseServerModel,
}: CloudConsentSheetProps) {
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Set on the first tap, so a second one before the button redraws sends no second request.
  const running = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (open) setError(null);
  }, [open, model.ref]);

  const agree = async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      await onAgree();
    } catch (failure) {
      if (mounted.current) setError(consentFailure(failure));
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const policy = model.policyUrl;
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={consentTitle(model)}
      testID="cloud-consent-sheet"
    >
      <View style={styles.body}>
        <View style={[styles.card, { backgroundColor: colors.ground, borderColor: colors.edge }]}>
          <Text {...chromeText} style={[type.body, styles.cardName, { color: colors.ink }]}>
            {`${providerLabel(model)} · ${model.name}`}
          </Text>
          {model.providerHost ? (
            <Text style={[type.small, { color: colors.inkMuted }]}>{model.providerHost}</Text>
          ) : null}
        </View>
        <Text style={[type.body, { color: colors.ink }]}>{consentBody(model)}</Text>
        {policy ? (
          <Tappable
            accessibilityRole="link"
            accessibilityLabel={policyLabel(model)}
            onPress={() => void Linking.openURL(policy)}
            style={styles.link}
          >
            <Text style={[type.body, styles.linkText, { color: colors.signalText }]}>
              {policyLabel(model)}
            </Text>
          </Tappable>
        ) : null}
        <Text style={[type.small, { color: colors.inkMuted }]}>{askAgainNote}</Text>
        {error ? (
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[type.body, { color: colors.danger }]}
          >
            {error}
          </Text>
        ) : null}
        <View style={styles.buttons}>
          <Button
            variant="primary"
            label={consentSend(model)}
            busy={busy}
            onPress={() => void agree()}
            testID="cloud-consent-send"
          />
          {onUseServerModel ? (
            <Button
              variant="quiet"
              label={useServerModel}
              disabled={busy}
              onPress={onUseServerModel}
              testID="cloud-consent-decline"
            />
          ) : null}
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: space.edge, gap: space.m },
  card: {
    borderWidth: 1,
    borderRadius: radius.card,
    paddingHorizontal: space.l,
    paddingVertical: space.m,
  },
  cardName: { fontFamily: fonts.bold },
  link: { alignSelf: 'flex-start', paddingVertical: space.xs },
  linkText: { fontFamily: fonts.bold },
  buttons: { gap: space.s, paddingTop: space.s },
});
