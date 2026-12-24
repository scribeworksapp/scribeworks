import { StyleSheet, Text, View } from 'react-native';
import { Button, fonts, Icon, radius, space, type, useTheme, type IconName } from '../../theme';

export interface VoiceNoticeProps {
  // 'wait' asks for something (amber), 'danger' says something failed (red), 'neutral' only says how things are
  // (outlined).
  tone: 'wait' | 'danger' | 'neutral';
  icon: IconName;
  title: string;
  line?: string | null;
  action?: { label: string; onPress(): void };
  testID?: string;
}

// The notice box of the voice profile screens: a part that wasn't kept (S1), off or deleted (S2), make it again (S3, S8)
// and sign again (S7).
export function VoiceNotice({ tone, icon, title, line, action, testID }: VoiceNoticeProps) {
  const { colors } = useTheme();
  const look = {
    wait: {
      box: colors.waitSoft,
      edge: colors.waitSoft,
      icon: colors.wait,
      title: colors.ink,
      line: colors.inkDim,
    },
    danger: {
      box: colors.dangerSoft,
      edge: colors.dangerSoft,
      icon: colors.danger,
      title: colors.danger,
      line: colors.danger,
    },
    neutral: {
      box: colors.ground,
      edge: colors.edgeStrong,
      icon: colors.inkMuted,
      title: colors.ink,
      line: colors.inkDim,
    },
  }[tone];
  return (
    <View
      testID={testID}
      style={[styles.box, { backgroundColor: look.box, borderColor: look.edge }]}
    >
      <Icon name={icon} color={look.icon} size={18} />
      <View style={styles.text}>
        <Text style={[type.small, styles.bold, { color: look.title }]}>{title}</Text>
        {line ? <Text style={[type.small, { color: look.line }]}>{line}</Text> : null}
        {action ? (
          <View style={styles.action}>
            <Button variant="primary" size="small" label={action.label} onPress={action.onPress} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    gap: space.s,
    borderWidth: 1,
    borderRadius: radius.card,
    padding: space.m,
  },
  text: { flex: 1, gap: 2 },
  bold: { fontFamily: fonts.bold },
  action: { alignSelf: 'flex-start', paddingTop: space.s },
});
