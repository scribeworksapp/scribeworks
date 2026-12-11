/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import type { FC } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { PhoneSpeakers } from '../../../core/recordings/types';
import { fonts, useTheme } from '../../../theme';

export interface PhoneSpeakersNoticeProps {
  speakers: PhoneSpeakers;
  hasLocalAudio: boolean;
  // The audio is on its way to the server.
  uploading: boolean;
  onUploadOnce(): void;
  // The phone's retry (D15); left out when it can't try again. progress is 0..1 while it runs, error what the last try said.
  tryAgain?: { progress: number | null; error: string | null; onPress(): void };
}

// True when the phone gave up or could not start, so the server has to find the speakers.
export function isPhoneFallback(speakers: PhoneSpeakers | undefined): boolean {
  if (!speakers) return false;
  if (speakers.state === 'failed') return true;
  return (
    speakers.state === 'skipped' &&
    (speakers.reason === 'too_slow' || speakers.reason === 'no_models')
  );
}

function reason(speakers: PhoneSpeakers): string {
  if (speakers.state === 'failed')
    return "This phone couldn't finish finding them after two tries.";
  if (speakers.reason === 'too_slow') return 'This phone is too slow to find them.';
  return "The speaker models aren't on this phone yet.";
}

// P5, S4, S5, S11: the phone hands speakers to the server. The phone never uploads audio on its own (D15).
export const PhoneSpeakersNotice: FC<PhoneSpeakersNoticeProps> = ({
  speakers,
  hasLocalAudio,
  uploading,
  onUploadOnce,
  tryAgain,
}) => {
  const { colors } = useTheme();
  const retrying = tryAgain?.progress != null;
  const offerUpload = hasLocalAudio && !uploading && !retrying;
  const next = offerUpload
    ? 'The transcript is done. Upload audio is off, so the audio stays here unless you send it.'
    : 'The transcript is done, and the speakers arrive after the audio uploads.';
  return (
    <View
      testID="phone-speakers-notice"
      style={[styles.root, { backgroundColor: colors.infoSoft, borderColor: colors.edge }]}
    >
      <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
        Your server will find the speakers
      </Text>
      <Text style={[styles.body, { color: colors.inkMuted }]}>
        {retrying ? 'The transcript is done.' : `${reason(speakers)} ${next}`}
      </Text>
      {tryAgain?.progress != null ? (
        <Text testID="phone-speakers-retrying" style={[styles.body, { color: colors.inkMuted }]}>
          {`Finding speakers ${Math.round(tryAgain.progress * 100)}%`}
        </Text>
      ) : null}
      {tryAgain?.error ? (
        <Text style={[styles.body, { color: colors.danger }]}>{tryAgain.error}</Text>
      ) : null}
      {tryAgain && !retrying ? (
        <Pressable
          accessibilityRole="button"
          onPress={tryAgain.onPress}
          style={[styles.button, { borderColor: colors.edgeStrong }]}
        >
          <Text style={[styles.buttonText, { color: colors.inkMuted }]}>Try again</Text>
        </Pressable>
      ) : null}
      {offerUpload ? (
        <Pressable
          accessibilityRole="button"
          onPress={onUploadOnce}
          style={[styles.button, { borderColor: colors.edgeStrong }]}
        >
          <Text style={[styles.buttonText, { color: colors.inkMuted }]}>
            Upload audio for this one
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  root: { borderWidth: 1, borderRadius: 20, padding: 16, gap: 8 },
  title: { fontFamily: fonts.bold, fontSize: 18 },
  body: { fontFamily: fonts.regular, fontSize: 16 },
  button: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  buttonText: { fontFamily: fonts.regular, fontSize: 16 },
});
