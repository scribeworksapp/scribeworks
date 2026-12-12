import { useEffect, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { durations, easeOut, useReduceMotion } from './motion';
import { space } from './tokens';

const rise = space.s; // 8 dp (SCR-1133 design, Motion)

// Fades in and rises 8 dp as it appears (a new transcript line). Under Reduce Motion it is a plain fade.
export function FadeInRise({
  children,
  style,
  testID,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const reduceMotion = useReduceMotion();
  const opacity = useSharedValue(0);
  const offset = useSharedValue(reduceMotion ? 0 : rise);
  useEffect(() => {
    const timing = { duration: durations.base, easing: easeOut };
    opacity.value = withTiming(1, timing);
    offset.value = reduceMotion ? 0 : withTiming(0, timing);
  }, [opacity, offset, reduceMotion]);
  const animated = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: offset.value }],
  }));
  return (
    <Animated.View testID={testID} style={[style, animated]}>
      {children}
    </Animated.View>
  );
}
