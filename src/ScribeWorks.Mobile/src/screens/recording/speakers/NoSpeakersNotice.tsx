import type { FC } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { PhoneSpeakers } from '../../../core/recordings/types';
import { Button, Icon, radius, space, type, useTheme } from '../../../theme';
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
  // The upload button waits for the call to return.
  busy?: boolean;
  tryAgain?: PhoneSpeakersNoticeProps['tryAgain'];
  // Where the phone's own try stands; a fallback shows P5's notice instead.
  speakers?: PhoneSpeakers;
}

// S12: speakers are found from the audio on the server, so a recording whose audio stayed on the phone has none.
export const NoSpeakersNotice: FC<NoSpeakersNoticeProps> = ({
  hasLocalAudio,
  uploading,
  onUploadOnce,
  busy = false,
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
        busy={busy}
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
        <Button
          variant="secondary"
          size="small"
          label="Upload audio for this one"
          busyLabel="Uploading audio…"
          busy={busy}
          onPress={onUploadOnce}
        />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.card,
    padding: space.m,
    gap: space.s,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  title: { ...type.title, flex: 1 },
  body: { ...type.body },
});
