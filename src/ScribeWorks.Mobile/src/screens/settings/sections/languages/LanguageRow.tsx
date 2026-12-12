import { useCallback, useRef, useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import {
  chromeText,
  durations,
  fonts,
  Icon,
  mono,
  radius,
  space,
  Tappable,
  Toggle,
  type,
  useHaptics,
  useReduceMotion,
  useTheme,
} from '../../../../theme';
import { languageTag } from '../../../../core/languages/languages';
import { dropIndex, releaseDrag, shiftFor } from './dragOrder';

// What every row of the list shares while one is held: which row, how far it moved, where it would land, and how tall
// each row is. Shared values, so a drag moves rows without a React render.
export interface DragState {
  active: SharedValue<number>;
  over: SharedValue<number>;
  y: SharedValue<number>;
  // Which gesture holds the row: 1 the grip, 2 a long press on the row. The other one ignores the touch.
  owner: SharedValue<number>;
  heights: SharedValue<number[]>;
  // Records one row's height. The list keeps the array in a ref and hands the UI thread a copy, so rows that lay out in
  // the same tick can't overwrite each other.
  setHeight(index: number, height: number): void;
}

export function useDragState(): DragState {
  const heights = useSharedValue<number[]>([]);
  const known = useRef<number[]>([]);
  const setHeight = useCallback(
    (index: number, height: number) => {
      known.current[index] = height;
      heights.value = [...known.current];
    },
    [heights],
  );
  return {
    active: useSharedValue(-1),
    over: useSharedValue(-1),
    y: useSharedValue(0),
    owner: useSharedValue(0),
    heights,
    setHeight,
  };
}

export interface LanguageRowProps {
  index: number;
  count: number;
  code: string;
  name: string;
  on: boolean;
  subtitle: string;
  greyed: boolean;
  drag: DragState;
  onToggle(next: boolean): Promise<void>;
  onMove(from: number, to: number): void;
  onRemove(): void;
}

const removeWidth = 88;
const longPressMs = 250;

// One language of the list (P1 of the mock-ups): a grip, the name with its code, a line about the start, a switch.
// Drag from the grip or hold the row; swipe left for Remove. The same moves are accessibility actions.
export function LanguageRow({
  index,
  count,
  code,
  name,
  on,
  subtitle,
  greyed,
  drag,
  onToggle,
  onMove,
  onRemove,
}: LanguageRowProps) {
  const { colors } = useTheme();
  const { play } = useHaptics();
  const reduceMotion = useReduceMotion();
  const swipe = useSharedValue(0);
  const swipeStart = useSharedValue(0);
  const ms = reduceMotion ? 0 : durations.fast;
  // Only a row swiped open shows its Remove button to a screen reader; the Remove action covers a closed row.
  const [revealed, setRevealed] = useState(false);

  const lifted = () => play('selection');
  const drop = (from: number, to: number) => onMove(from, to);

  const begin = (source: number) => {
    'worklet';
    if (drag.owner.value !== 0) return;
    drag.owner.value = source;
    drag.active.value = index;
    drag.over.value = index;
    drag.y.value = 0;
    runOnJS(lifted)();
  };
  const move = (source: number, dy: number) => {
    'worklet';
    if (drag.owner.value !== source) return;
    drag.y.value = dy;
    drag.over.value = dropIndex(index, dy, drag.heights.value, count);
  };
  // Dropped where it was: the held row slides back, then the state clears. It sits above `end`: a worklet
  // captures its variables when it is created, so one defined further down would be undefined on the UI thread.
  const settle = (done: () => void) => {
    'worklet';
    drag.y.value = withTiming(0, { duration: ms }, () => done());
  };
  const end = (source: number) => {
    'worklet';
    if (drag.owner.value !== source) return;
    const to = releaseDrag(drag, index, settle);
    if (to !== null) runOnJS(drop)(index, to);
  };

  const gripGesture = Gesture.Pan()
    .onStart(() => begin(1))
    .onUpdate((e) => move(1, e.translationY))
    .onFinalize(() => end(1));
  const holdGesture = Gesture.Pan()
    .activateAfterLongPress(longPressMs)
    .onStart(() => begin(2))
    .onUpdate((e) => move(2, e.translationY))
    .onFinalize(() => end(2));
  const swipeGesture = Gesture.Pan()
    .activeOffsetX([-12, 12])
    .failOffsetY([-10, 10])
    .onStart(() => {
      swipeStart.value = swipe.value;
    })
    .onUpdate((e) => {
      swipe.value = Math.max(-removeWidth, Math.min(0, swipeStart.value + e.translationX));
    })
    .onEnd(() => {
      const open = swipe.value < -removeWidth / 2;
      swipe.value = withTiming(open ? -removeWidth : 0, { duration: ms });
      runOnJS(setRevealed)(open);
    });
  const rowGesture = Gesture.Simultaneous(swipeGesture, holdGesture);

  const place = useAnimatedStyle(() => {
    const held = drag.active.value;
    if (held === index) {
      return { transform: [{ translateY: drag.y.value }], zIndex: 2, elevation: 6, opacity: 0.96 };
    }
    const shift =
      held < 0 ? 0 : shiftFor(index, held, drag.over.value, drag.heights.value[held] ?? 0);
    // Nothing held: the rows are already in their places, so they don't slide.
    return {
      transform: [{ translateY: held < 0 ? 0 : withTiming(shift, { duration: ms }) }],
      zIndex: 0,
      elevation: 0,
      opacity: 1,
    };
  });
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: swipe.value }] }));

  const onLayout = (event: LayoutChangeEvent) => {
    drag.setHeight(index, event.nativeEvent.layout.height);
  };

  const actions = [
    ...(index > 0 ? [{ name: 'moveUp', label: 'Move up' }] : []),
    ...(index < count - 1 ? [{ name: 'moveDown', label: 'Move down' }] : []),
    { name: 'remove', label: 'Remove' },
  ];
  const onAction = (actionName: string) => {
    if (actionName === 'moveUp') onMove(index, index - 1);
    else if (actionName === 'moveDown') onMove(index, index + 1);
    else if (actionName === 'remove') onRemove();
  };

  return (
    <Animated.View
      onLayout={onLayout}
      style={[
        styles.row,
        { backgroundColor: colors.panel },
        index > 0 ? { borderTopWidth: 1, borderTopColor: colors.edge } : null,
        place,
      ]}
    >
      <View
        style={[styles.remove, { backgroundColor: colors.danger }]}
        accessibilityElementsHidden={!revealed}
        importantForAccessibility={revealed ? 'auto' : 'no-hide-descendants'}
      >
        <Tappable
          shape="row"
          accessibilityRole="button"
          accessibilityLabel={`Remove ${name}`}
          haptic="selection"
          onPress={onRemove}
          style={styles.removeTap}
        >
          <Text
            {...chromeText}
            style={[type.body, { color: colors.panel, fontFamily: fonts.bold }]}
          >
            Remove
          </Text>
        </Tappable>
      </View>
      <GestureDetector gesture={rowGesture}>
        <Animated.View style={[styles.content, { backgroundColor: colors.panel }, slide]}>
          <GestureDetector gesture={gripGesture}>
            <View style={styles.grip} testID={`language-grip-${code}`}>
              <Icon name="grip" color={colors.inkMuted} size={24} />
            </View>
          </GestureDetector>
          <View
            accessible
            accessibilityLabel={`${name}, ${subtitle}`}
            accessibilityActions={actions}
            onAccessibilityAction={(e) => onAction(e.nativeEvent.actionName)}
            style={[styles.text, greyed ? styles.greyed : null]}
          >
            <View style={styles.nameLine}>
              <Text
                {...chromeText}
                style={[type.body, { color: colors.ink, fontFamily: fonts.bold }]}
              >
                {name}
              </Text>
              <Text
                {...chromeText}
                style={[
                  styles.tag,
                  {
                    color: colors.inkMuted,
                    borderColor: colors.edgeStrong,
                    backgroundColor: colors.ground,
                  },
                ]}
              >
                {languageTag(code)}
              </Text>
            </View>
            <Text {...chromeText} style={[type.small, { color: colors.inkMuted }]}>
              {subtitle}
            </Text>
          </View>
          <View style={greyed ? styles.greyed : null}>
            <Toggle accessibilityLabel={name} value={on} onChange={onToggle} />
          </View>
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { overflow: 'hidden' },
  remove: { position: 'absolute', top: 0, right: 0, bottom: 0, width: removeWidth },
  removeTap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: space.m,
    paddingRight: space.edge,
    gap: space.s,
  },
  grip: { width: 44, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  greyed: { opacity: 0.55 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  tag: {
    ...type.caption,
    fontFamily: mono ?? fonts.bold,
    fontWeight: '700',
    borderWidth: 1,
    borderRadius: radius.control / 2,
    paddingHorizontal: 5,
    overflow: 'hidden',
  },
});
