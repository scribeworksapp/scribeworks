import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { durations, easeOut, useReduceMotion, useTheme } from '../../theme';

// The tint behind the transcript line being played. It fades in and out as playback moves from line to line instead
// of switching; under Reduce Motion it switches. Put it first inside the line: it fills the line behind the text.
export function PlayingHighlight({ on }: { on: boolean }) {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const shown = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    shown.value = reduceMotion
      ? Number(on)
      : withTiming(Number(on), { duration: durations.fast, easing: easeOut });
  }, [on, reduceMotion, shown]);
  const fade = useAnimatedStyle(() => ({ opacity: shown.value }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.signalSoft }, fade]}
    />
  );
}
