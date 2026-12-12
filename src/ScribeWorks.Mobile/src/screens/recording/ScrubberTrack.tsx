import { useEffect } from 'react';
import { StyleSheet, View, type GestureResponderHandlers } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useReduceMotion } from '../../theme';

// How often the player reports where it is (expo-audio's default is 500 ms). The track glides between reports.
export const PLAYER_UPDATE_MS = 250;
export const playerOptions = { updateInterval: PLAYER_UPDATE_MS };

// A jump bigger than this many reports is a seek: the track goes straight there instead of sliding.
const SEEK_REPORTS = 3;

export interface ScrubberTrackProps {
  // 0 to 1: where playback is, or where the finger is while dragging.
  fraction: number;
  playing: boolean;
  dragging: boolean;
  durationMs: number;
  panHandlers: GestureResponderHandlers;
  onWidth(width: number): void;
  color: string;
  trackColor: string;
  thumbSize: number;
  trackHeight: number;
  hitHeight: number;
}

// The seek track under a recording. While playing, the fill and the dot move on the UI thread towards where playback
// will be at the next report, so they glide instead of stepping each time the player reports. Paused, dragging or
// under Reduce Motion they sit exactly at `fraction`.
export function ScrubberTrack({
  fraction,
  playing,
  dragging,
  durationMs,
  panHandlers,
  onWidth,
  color,
  trackColor,
  thumbSize,
  trackHeight,
  hitHeight,
}: ScrubberTrackProps) {
  const reduceMotion = useReduceMotion();
  const progress = useSharedValue(fraction);

  useEffect(() => {
    if (!playing || dragging || reduceMotion || durationMs <= 0) {
      progress.value = fraction;
      return;
    }
    const step = PLAYER_UPDATE_MS / durationMs;
    if (Math.abs(progress.value - fraction) > step * SEEK_REPORTS) progress.value = fraction;
    progress.value = withTiming(Math.min(1, fraction + step), {
      duration: PLAYER_UPDATE_MS,
      easing: Easing.linear,
    });
  }, [fraction, playing, dragging, reduceMotion, durationMs, progress]);

  // Percentages, so the first frame is right before the track has been measured.
  const fill = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));
  const thumb = useAnimatedStyle(() => ({ left: `${progress.value * 100}%` }));

  return (
    <View
      {...panHandlers}
      onLayout={(e) => onWidth(e.nativeEvent.layout.width)}
      accessibilityRole="adjustable"
      accessibilityLabel="Seek"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(fraction * 100) }}
      testID="recording-scrubber"
      style={[styles.hit, { height: hitHeight }]}
    >
      <View
        pointerEvents="none"
        style={[
          styles.track,
          { height: trackHeight, borderRadius: trackHeight / 2, backgroundColor: trackColor },
        ]}
      >
        <Animated.View
          testID="recording-scrubber-fill"
          style={[styles.fill, { backgroundColor: color }, fill]}
        />
      </View>
      <Animated.View
        pointerEvents="none"
        testID="recording-scrubber-thumb"
        style={[
          styles.thumb,
          {
            width: thumbSize,
            height: thumbSize,
            borderRadius: thumbSize / 2,
            top: (hitHeight - thumbSize) / 2,
            marginLeft: -thumbSize / 2,
            backgroundColor: color,
          },
          thumb,
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  hit: { justifyContent: 'center' },
  track: { overflow: 'hidden' },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  thumb: { position: 'absolute' },
});
