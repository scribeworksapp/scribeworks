import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fonts, useTheme } from '../../theme';

export type RecordingTab = 'summary' | 'transcript';

const labels: Record<RecordingTab, string> = { summary: 'Summary', transcript: 'Transcript' };

// SCR-3 P10: Summary and Transcript as a segmented control, the chosen half filled.
export function RecordingTabs({
  tab,
  onPick,
}: {
  tab: RecordingTab;
  onPick: (tab: RecordingTab) => void;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={[styles.root, { borderColor: colors.edgeStrong }]}
      accessibilityRole="tablist"
      testID="recording-tabs"
    >
      {(['summary', 'transcript'] as const).map((name) => {
        const selected = tab === name;
        return (
          <Pressable
            key={name}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onPick(name)}
            style={[styles.segment, { backgroundColor: selected ? colors.ink : 'transparent' }]}
          >
            <Text style={[styles.label, { color: selected ? colors.ground : colors.inkMuted }]}>
              {labels[name]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flexDirection: 'row', borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  segment: { flex: 1, alignItems: 'center', paddingVertical: 12 },
  label: { fontFamily: fonts.bold, fontSize: 17 },
});
