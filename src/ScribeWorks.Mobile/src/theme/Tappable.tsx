import { useState, type ReactNode } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { useHaptics, type HapticKind } from './haptics';
import { durations, useReduceMotion } from './motion';
import { isRounded, splitRoundedStyle } from './roundedClip';
import { size } from './tokens';
import { useTheme } from './useTheme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type TappableProps = Omit<PressableProps, 'style' | 'children'> & {
  shape?: 'surface' | 'icon' | 'row';
  haptic?: HapticKind;
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
  pressedStyle?: StyleProp<ViewStyle>;
  // React Native's own switch that forces the pressed state (react-native-web honours it); the parity matrix uses it.
  testOnly_pressed?: boolean;
  children?: ReactNode;
};

const disabledOpacity = 0.4;

// The one tappable thing: Android shows the system ripple, clipped to the corners; iOS and web dim to 0.6 and scales to 0.97 on press-in and eases
// back on release. `busy` ignores presses, `disabled` dims, and an `icon` reaches a 44 x 44 hit area with hitSlop.
export function Tappable({
  shape = 'surface',
  haptic,
  busy = false,
  disabled,
  style,
  pressedStyle,
  testOnly_pressed,
  onPress,
  onPressIn,
  onPressOut,
  hitSlop,
  accessibilityState,
  children,
  ...rest
}: TappableProps) {
  const { colors, scheme } = useTheme();
  const { play } = useHaptics();
  const reduceMotion = useReduceMotion();
  const [touched, setTouched] = useState(false);
  const pressed = touched || testOnly_pressed === true;
  const inert = busy || !!disabled;

  const handlePress = (event: GestureResponderEvent) => {
    if (inert) return;
    if (haptic) play(haptic);
    onPress?.(event);
  };

  const flat = StyleSheet.flatten(style) ?? {};
  const slopFor = (dimension: unknown) =>
    typeof dimension === 'number' ? Math.max(0, Math.ceil((size.touchTarget - dimension) / 2)) : 0;
  const iconSlop =
    shape === 'icon'
      ? {
          top: slopFor(flat.height),
          bottom: slopFor(flat.height),
          left: slopFor(flat.width),
          right: slopFor(flat.width),
        }
      : undefined;

  const dims = Platform.OS !== 'android';
  const dimPressed =
    pressed && dims ? { opacity: 0.6, transform: [{ scale: reduceMotion ? 1 : 0.97 }] } : undefined;
  const transition = dims
    ? ({
        transitionProperty: ['opacity', 'transform'],
        transitionDuration: pressed ? durations.press : durations.release,
      } as ViewStyle)
    : undefined;

  // Android clips a ripple to the Pressable's rectangle, so a rounded one sits in a View that clips to its corners
  // (SCR-1203). The icon shape's ripple is borderless and round already.
  const clip =
    Platform.OS === 'android' && shape !== 'icon' && isRounded(flat)
      ? splitRoundedStyle(flat)
      : null;

  const pressable = (
    <AnimatedPressable
      {...rest}
      testOnly_pressed={testOnly_pressed}
      disabled={inert}
      hitSlop={hitSlop ?? iconSlop}
      onPress={handlePress}
      onPressIn={(event) => {
        setTouched(true);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        setTouched(false);
        onPressOut?.(event);
      }}
      android_ripple={{
        color: scheme === 'dark' ? `${colors.ink}33` : `${colors.ink}22`,
        borderless: shape === 'icon',
        radius: shape === 'icon' ? size.touchTarget / 2 : undefined,
      }}
      accessibilityState={{ ...accessibilityState, busy, disabled: inert }}
      style={[
        clip ? clip.inner : style,
        transition,
        disabled && !busy ? { opacity: disabledOpacity } : undefined,
        dimPressed,
        pressed ? pressedStyle : undefined,
      ]}
    >
      {children}
    </AnimatedPressable>
  );
  return clip ? <View style={clip.outer}>{pressable}</View> : pressable;
}
