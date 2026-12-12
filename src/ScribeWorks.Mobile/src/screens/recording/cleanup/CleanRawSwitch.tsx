import { StyleSheet, Text, View } from 'react-native';
import { chromeText, radius, size, space, Tappable, type, fonts, useTheme } from '../../../theme';
import type { TranscriptVersion } from './useCleanup';

export interface CleanRawSwitchProps {
  version: TranscriptVersion;
  // False while the view has not loaded or the recording has no clean text: the switch is not shown.
  hasCleanText: boolean;
  onChange: (version: TranscriptVersion) => void;
}

const options: { id: TranscriptVersion; label: string }[] = [
  { id: 'clean', label: 'Clean' },
  { id: 'raw', label: 'Raw' },
];

// P12: the Clean and Raw switch, compact enough for the tab row.
export function CleanRawSwitch({ version, hasCleanText, onChange }: CleanRawSwitchProps) {
  const { colors } = useTheme();
  if (!hasCleanText) return null;
  return (
    <View
      testID="cleanup-switch"
      accessibilityRole="radiogroup"
      style={[styles.group, { borderColor: colors.edgeStrong }]}
    >
      {options.map((option) => {
        const selected = version === option.id;
        return (
          <Tappable
            key={option.id}
            haptic="selection"
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.id)}
            style={[styles.option, selected && { backgroundColor: colors.ink }]}
          >
            <Text
              {...chromeText}
              style={[styles.label, { color: selected ? colors.ground : colors.inkMuted }]}
            >
              {option.label}
            </Text>
          </Tappable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    flexDirection: 'row',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.control,
    overflow: 'hidden',
  },
  option: {
    minHeight: size.chip,
    justifyContent: 'center',
    paddingHorizontal: space.m,
  },
  label: { ...type.small, fontFamily: fonts.bold },
});
