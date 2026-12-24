import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { useHaptics } from './haptics';
import { durations, easeOut, useReduceMotion } from './motion';
import { Tappable } from './Tappable';
import { useTheme } from './useTheme';

export type ToggleProps = {
  value: boolean;
  onChange(next: boolean): Promise<void>;
  accessibilityLabel: string;
  // What a screen reader says after the label, for a switch whose effect the label alone doesn't give.
  accessibilityHint?: string;
  onError?(error: unknown): void;
  disabled?: boolean;
  testID?: string;
  testOnly_pressed?: boolean;
};

const trackWidth = 48;
const trackHeight = 28;
const thumb = 22;
const inset = (trackHeight - thumb) / 2;

// Optimistic: it flips at once and plays the selection haptic, then saves. When the save rejects it flips back and
// calls `onError` (the screen shows the message with useToast()). A second tap while a save runs is ignored.
export function Toggle({
  value,
  onChange,
  accessibilityLabel,
  accessibilityHint,
  onError,
  disabled,
  testID,
  testOnly_pressed,
}: ToggleProps) {
  const { colors } = useTheme();
  const { play } = useHaptics();
  const reduceMotion = useReduceMotion();
  const [shown, setShown] = useState(value);
  const saving = useRef(false);
  useEffect(() => {
    if (!saving.current) setShown(value);
  }, [value]);

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: withTiming(shown ? trackWidth - thumb - inset * 2 : 0, {
          duration: reduceMotion ? 0 : durations.fast,
          easing: easeOut,
        }),
      },
    ],
  }));

  const flip = async () => {
    if (saving.current) return;
    const next = !shown;
    saving.current = true;
    setShown(next);
    play('selection');
    try {
      await onChange(next);
    } catch (error) {
      setShown(!next);
      onError?.(error);
    } finally {
      saving.current = false;
    }
  };

  return (
    <Tappable
      shape="icon"
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ checked: shown }}
      disabled={disabled}
      testOnly_pressed={testOnly_pressed}
      onPress={() => void flip()}
      style={styles.hit}
    >
      <View style={[styles.track, { backgroundColor: shown ? colors.ok : colors.edgeStrong }]}>
        <Animated.View style={[styles.thumb, { backgroundColor: colors.panel }, thumbStyle]} />
      </View>
    </Tappable>
  );
}

const styles = StyleSheet.create({
  // The track is its own View: on Android a borderless ripple replaces the pressable's background, so a colour set on
  // the Tappable itself never draws.
  hit: { width: trackWidth, height: trackHeight },
  track: {
    width: trackWidth,
    height: trackHeight,
    borderRadius: trackHeight / 2,
    padding: inset,
    justifyContent: 'center',
  },
  thumb: { width: thumb, height: thumb, borderRadius: thumb / 2 },
});
