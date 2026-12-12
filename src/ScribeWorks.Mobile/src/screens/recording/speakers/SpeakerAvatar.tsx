import { StyleSheet, Text, View } from 'react-native';
import type { SpeakerRow } from '../../../core/speakers/SpeakersApi';
import { chromeText, fonts, useTheme } from '../../../theme';

// A round avatar: the speaker's initials on their tint (grey with the number above six). The ring is the text colour,
// so the shape reads without the tint.
export function SpeakerAvatar({
  row,
  size = 32,
}: {
  row: Pick<SpeakerRow, 'initials' | 'tint' | 'label'>;
  size?: number;
}) {
  const { colors } = useTheme();
  const tint = colors.speakerTints[row.tint] ?? colors.speakerTints[0];
  return (
    <View
      accessibilityLabel={row.label}
      testID="speaker-avatar"
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: tint.bg,
          borderColor: tint.fg,
        },
      ]}
    >
      <Text
        {...chromeText}
        style={{ color: tint.fg, fontFamily: fonts.bold, fontSize: Math.round(size * 0.38) }}
      >
        {row.initials}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.5 },
});
