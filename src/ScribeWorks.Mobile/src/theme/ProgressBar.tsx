import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { durations, easeOut, useReduceMotion } from './motion';
import { useTheme } from './useTheme';

export interface ProgressBarProps {
  // 0 to 1.
  value: number;
  tone?: 'info' | 'wait' | 'danger';
  testID?: string;
}

const barHeight = 3; // the thin bar under the status line (strips-light.png)

// A thin bar that animates to its new value (150-250 ms, ease-out); under Reduce Motion it jumps.
export function ProgressBar({ value, tone = 'info', testID }: ProgressBarProps) {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const clamped = Math.min(1, Math.max(0, value));
  const shown = useSharedValue(clamped);
  useEffect(() => {
    shown.value = reduceMotion
      ? clamped
      : withTiming(clamped, { duration: durations.base, easing: easeOut });
  }, [clamped, reduceMotion, shown]);
  const fill = useAnimatedStyle(() => ({ width: `${shown.value * 100}%` }));
  return (
    <View
      testID={testID}
      style={[styles.track, { backgroundColor: colors.edge }]}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
    >
      <Animated.View
        testID={testID ? `${testID}-fill` : undefined}
        style={[styles.fill, { backgroundColor: colors[tone] }, fill]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: barHeight, borderRadius: barHeight / 2, overflow: 'hidden' },
  fill: { height: barHeight, borderRadius: barHeight / 2 },
});
