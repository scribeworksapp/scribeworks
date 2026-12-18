import { StyleSheet, Text, View } from 'react-native';
import {
  BottomSheet,
  Button,
  fonts,
  Icon,
  space,
  type,
  useTheme,
  type IconName,
} from '../../../theme';

export const fivePointsTestId = 'improve-five-points';

// The five points, in the words of the mock-ups (P2, the same as W1 on the web).
const points: { icon: IconName; title: string; text: string }[] = [
  {
    icon: 'edit',
    title: 'You can correct words on the web',
    text: 'Fix a wrong word in your own recordings. You never have to.',
  },
  {
    icon: 'waveform',
    title: 'Your recordings and corrections train the speech models here',
    text: 'They are used to test and train the models this server offers.',
  },
  {
    icon: 'users',
    title: "This server's admins can see what you change",
    text: "The words before and after, whose recording it was and its date. They can't open the recording.",
  },
  {
    icon: 'cloud',
    title: 'It stays on this server unless an admin exports it',
    text: 'An export has the audio of the lines you corrected. Nothing is sent to ScribeWorks.',
  },
  {
    icon: 'mic',
    title: "Other people's voices are in your recordings too",
    text: "Make sure they're happy for you to use them this way.",
  },
];

// P2: what joining means. The account changes only on Turn on.
export function FivePointsSheet({
  open,
  busy,
  onTurnOn,
  onClose,
}: {
  open: boolean;
  busy: boolean;
  onTurnOn: () => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Help improve transcription"
      scroll
      testID={fivePointsTestId}
    >
      <View style={styles.body}>
        {points.map((point) => (
          <View key={point.title} style={styles.point}>
            <View style={styles.icon}>
              <Icon name={point.icon} color={colors.inkMuted} size={22} />
            </View>
            <View style={styles.words}>
              <Text style={[type.body, { color: colors.ink, fontFamily: fonts.semibold }]}>
                {point.title}
              </Text>
              <Text style={[type.body, { color: colors.inkMuted }]}>{point.text}</Text>
            </View>
          </View>
        ))}
        <Button label="Turn on" variant="primary" busy={busy} disabled={busy} onPress={onTurnOn} />
        <Button label="Not now" variant="quiet" disabled={busy} onPress={onClose} />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: space.l, paddingBottom: space.l, gap: space.m },
  point: { flexDirection: 'row', gap: space.m },
  icon: { width: 24, paddingTop: 2, alignItems: 'center' },
  words: { flex: 1 },
});
