/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fonts, useTheme } from '../../../theme';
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

// P12: the Clean and Raw switch above the transcript.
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
          <Pressable
            key={option.id}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.id)}
            style={[styles.option, selected && { backgroundColor: colors.ink }]}
          >
            <Text
              style={{
                color: selected ? colors.ground : colors.inkMuted,
                fontFamily: fonts.bold,
                fontSize: 17,
              }}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { flexDirection: 'row', borderWidth: 1, borderRadius: 10, overflow: 'hidden' },
  option: { paddingHorizontal: 18, paddingVertical: 8 },
});
