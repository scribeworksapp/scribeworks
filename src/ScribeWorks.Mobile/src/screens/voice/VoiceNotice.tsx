import { StyleSheet, Text, View } from 'react-native';
import { Button, fonts, Icon, radius, space, type, useTheme, type IconName } from '../../theme';

export interface VoiceNoticeProps {
  // 'wait' asks for something (amber); 'neutral' only says how things are (outlined).
  tone: 'wait' | 'neutral';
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
  const box =
    tone === 'wait'
      ? { backgroundColor: colors.waitSoft, borderColor: colors.waitSoft }
      : { backgroundColor: colors.ground, borderColor: colors.edgeStrong };
  return (
    <View testID={testID} style={[styles.box, box]}>
      <Icon name={icon} color={tone === 'wait' ? colors.wait : colors.inkMuted} size={18} />
      <View style={styles.text}>
        <Text style={[type.small, styles.bold, { color: colors.ink }]}>{title}</Text>
        {line ? <Text style={[type.small, { color: colors.inkDim }]}>{line}</Text> : null}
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
