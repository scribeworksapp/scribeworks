import { useEffect, useRef, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import {
  chromeText,
  durations,
  easeOut,
  size,
  space,
  Tappable,
  type,
  fonts,
  useTheme,
} from '../../theme';

export type RecordingTab = 'summary' | 'transcript';

const labels: Record<RecordingTab, string> = { summary: 'Summary', transcript: 'Transcript' };
const underline = 2; // p4c: the selected tab's underline

// P4c: Summary and Transcript as 40 dp tabs, the chosen one underlined. `right` is drawn at the end of the row. When
// `children` is given, it is drawn under the row and cross-fades over `durations.fast` when the tab changes. The shared
// recording screen uses this too, so it keeps `tab` and `onPick` rather than taking `page`.
export function RecordingTabs({
  tab,
  onPick,
  right,
  children,
}: {
  tab: RecordingTab;
  onPick: (tab: RecordingTab) => void;
  right?: ReactNode;
  children?: ReactNode;
}) {
  const { colors } = useTheme();
  const opacity = useSharedValue(1);
  const shownTab = useRef(tab);
  useEffect(() => {
    // Only a change of tab cross-fades; the first render shows the content at once.
    if (shownTab.current === tab) return;
    shownTab.current = tab;
    opacity.value = 0;
    opacity.value = withTiming(1, { duration: durations.fast, easing: easeOut });
  }, [tab, opacity]);
  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <>
      <View style={[styles.row, { borderBottomColor: colors.edge }]}>
        <View style={styles.tabs} accessibilityRole="tablist" testID="recording-tabs">
          {(['summary', 'transcript'] as const).map((name) => {
            const selected = tab === name;
            return (
              <Tappable
                key={name}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => onPick(name)}
                haptic="selection"
                style={[styles.tab, { borderBottomColor: selected ? colors.ink : 'transparent' }]}
                testID={`recording-tab-${name}`}
              >
                <Text
                  {...chromeText}
                  style={[
                    type.body,
                    styles.label,
                    { color: selected ? colors.ink : colors.inkMuted },
                  ]}
                >
                  {labels[name]}
                </Text>
              </Tappable>
            );
          })}
        </View>
        {right}
      </View>
      {children !== undefined && (
        <Animated.View style={[styles.content, fade]}>{children}</Animated.View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    height: size.recordingTabs,
    borderBottomWidth: StyleSheet.hairlineWidth, // P4c: the hairline under the whole tab row
  },
  tabs: { flex: 1, flexDirection: 'row', gap: space.xl, height: size.recordingTabs },
  tab: {
    height: size.recordingTabs,
    justifyContent: 'center',
    borderBottomWidth: underline,
  },
  content: { flex: 1 },
  label: { fontFamily: fonts.bold },
});
