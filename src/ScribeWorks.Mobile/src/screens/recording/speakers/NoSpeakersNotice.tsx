/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import type { FC } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { PhoneSpeakers } from '../../../core/recordings/types';
import { fonts, Icon, useTheme } from '../../../theme';
import {
  isPhoneFallback,
  PhoneSpeakersNotice,
  type PhoneSpeakersNoticeProps,
} from './PhoneSpeakersNotice';

export interface NoSpeakersNoticeProps {
  hasLocalAudio: boolean;
  // The audio is on its way to the server.
  uploading: boolean;
  onUploadOnce(): void;
  tryAgain?: PhoneSpeakersNoticeProps['tryAgain'];
  // Where the phone's own try stands; a fallback shows P5's notice instead.
  speakers?: PhoneSpeakers;
}

// S12: speakers are found from the audio on the server, so a recording whose audio stayed on the phone has none.
export const NoSpeakersNotice: FC<NoSpeakersNoticeProps> = ({
  hasLocalAudio,
  uploading,
  onUploadOnce,
  tryAgain,
  speakers,
}) => {
  const { colors } = useTheme();
  if (speakers && (isPhoneFallback(speakers) || tryAgain?.progress != null))
    return (
      <PhoneSpeakersNotice
        speakers={speakers}
        hasLocalAudio={hasLocalAudio}
        uploading={uploading}
        onUploadOnce={onUploadOnce}
        tryAgain={tryAgain}
      />
    );
  let body: string;
  if (uploading) body = 'Uploading audio…';
  else if (hasLocalAudio) {
    body =
      "Your server finds speakers from the audio, and this recording's audio stayed on this phone (Upload audio is off).";
  } else {
    body =
      "Your server finds speakers from the audio, and this recording's audio is no longer on this phone, so it can't be uploaded.";
  }
  return (
    <View
      testID="no-speakers-notice"
      style={[styles.root, { backgroundColor: colors.waitSoft, borderColor: colors.edge }]}
    >
      <View style={styles.titleRow}>
        <Icon name="users" color={colors.wait} size={18} />
        <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
          No speakers for this recording
        </Text>
      </View>
      <Text style={[styles.body, { color: colors.inkMuted }]}>{body}</Text>
      {hasLocalAudio && !uploading ? (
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
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontFamily: fonts.bold, fontSize: 18 },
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
