import { StyleSheet, Text, View } from 'react-native';
import { ProgressBar } from './ProgressBar';
import { Icon } from './TabIcon';
import { Tappable } from './Tappable';
import { chromeText, fonts, radius, size, space, type } from './tokens';
import { useTheme } from './useTheme';

export interface StatusLineProps {
  // Any stage text; SCR-1131 changes the words. A bold lead may be split off with " · ".
  text: string;
  // 0 to 1; no bar without it.
  progress?: number;
  tone?: 'info' | 'wait' | 'danger';
  onPress?(): void;
  testID?: string;
}

// What the app is doing, on one line with a thin bar under it (strips-light.png, "Status line").
export function StatusLine({ text, progress, tone = 'info', onPress, testID }: StatusLineProps) {
  const { colors } = useTheme();
  const [lead, ...tail] = text.split(' · ');
  const detail = tail.join(' · ');
  return (
    <Tappable
      testID={testID}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={text}
      onPress={onPress}
      disabled={!onPress}
      shape="row"
      style={[styles.line, { backgroundColor: colors.panel, borderColor: colors.edge }]}
    >
      <View style={styles.row}>
        <Icon name="info" color={colors[tone]} size={18} />
        <Text numberOfLines={1} style={[styles.text, { color: colors.ink }]} {...chromeText}>
          <Text style={styles.lead}>{lead}</Text>
          {detail ? <Text style={{ color: colors.inkMuted }}>{` · ${detail}`}</Text> : null}
        </Text>
        {onPress ? <Icon name="forward" color={colors.inkMuted} size={18} /> : null}
      </View>
      {progress === undefined ? null : (
        <View style={styles.bar}>
          <ProgressBar value={progress} tone={tone} testID={testID ? `${testID}-bar` : undefined} />
        </View>
      )}
    </Tappable>
  );
}

const styles = StyleSheet.create({
  line: {
    minHeight: size.recordingTabs,
    justifyContent: 'center',
    paddingHorizontal: space.inset,
    paddingVertical: space.s,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.control,
  },
  // Over the line's bottom padding, so the line is the same height with and without a bar.
  bar: { position: 'absolute', left: space.inset, right: space.inset, bottom: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  text: { ...type.small, flex: 1 },
  lead: { fontFamily: fonts.bold },
});
