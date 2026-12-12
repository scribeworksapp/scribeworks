import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetScrollView,
  BottomSheetView,
  useBottomSheetTimingConfigs,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  BackHandler,
  Keyboard,
  Platform,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { durations, easeOut, useReduceMotion } from './motion';
import { chromeText, radius, space, type } from './tokens';
import { useTheme } from './useTheme';

export type BottomSheetProps = {
  open: boolean;
  onClose(): void;
  title?: string;
  children: ReactNode;
  // Scrolls its content once the sheet reaches 90% of the screen.
  scroll?: boolean;
  // Inputs inside are BottomSheetTextInput; the sheet is lifted above the keyboard and never taller than the room left.
  keyboard?: boolean;
  // Holds the sheet at its tallest (90% of the screen, or the room above the keyboard) so it keeps its height while
  // the content grows and shrinks, for example a search that filters a list.
  fill?: boolean;
  testID?: string;
};

const HANDLE_HEIGHT = 5;
const HANDLE_AREA = space.s * 2 + HANDLE_HEIGHT;

// The height of the on-screen keyboard while it is up. The window is not resized for it (edge-to-edge since Android 15),
// so the sheet has to size itself to the room above it.
function useKeyboardHeight(active: boolean) {
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  useEffect(() => {
    if (!active) return;
    const show = Keyboard.addListener('keyboardDidShow', (event) =>
      setKeyboardHeight(event.endCoordinates.height),
    );
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardHeight(0));
    return () => {
      show.remove();
      hide.remove();
      setKeyboardHeight(0);
    };
  }, [active]);
  return keyboardHeight;
}

// The one bottom sheet of the app (C5, D7): sized to its content up to 90% of the screen, a tap on the backdrop, a drag
// down and the Android back button close it. Under Reduce Motion it fades in place.
export function BottomSheet({
  open,
  onClose,
  title,
  children,
  scroll,
  keyboard,
  fill,
  testID,
}: BottomSheetProps) {
  const { colors } = useTheme();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const keyboardHeight = useKeyboardHeight(!!keyboard && open);
  // Android reports the keyboard height without the navigation bar under it; iOS includes the home indicator.
  const keyboardRoom =
    keyboardHeight > 0 ? keyboardHeight + (Platform.OS === 'android' ? insets.bottom : 0) : 0;
  // The library counts the handle inside this maximum.
  const maxContent = Math.round(
    keyboardRoom > 0 ? Math.min(height * 0.9, height - keyboardRoom - insets.top) : height * 0.9,
  );
  const instantTiming = useBottomSheetTimingConfigs({ duration: 0, easing: easeOut });
  const modal = useRef<React.ComponentRef<typeof BottomSheetModal>>(null);
  // The library's modal only takes a dismiss() once it has opened (it reports index 0) and only a present() once the
  // last dismiss has finished (onDismiss): a dismiss() before it has laid out leaves it in "dismissing" for good, and
  // a present() during a dismiss is lost. So the person's last word on `open` waits for those two moments.
  // closed -> opening -> open -> closing -> closed; anything but closed also separates our own dismiss() from theirs.
  const phase = useRef<'closed' | 'opening' | 'open' | 'closing'>('closed');
  const wanted = useRef(open);
  wanted.current = open;

  const sync = useCallback(() => {
    if (wanted.current && phase.current === 'closed') {
      phase.current = 'opening';
      // A keyboard left up by a field behind the sheet would hide the sheet and fire no event for its own fields.
      Keyboard.dismiss();
      modal.current?.present();
    } else if (!wanted.current && phase.current === 'open') {
      phase.current = 'closing';
      modal.current?.dismiss();
    }
  }, []);

  // Bumped when our own dismiss has finished: the library clears its mount state just before onDismiss, and a present()
  // in the same tick still sees it as mounted, so the next present() waits for that render.
  const [dismissCount, setDismissCount] = useState(0);
  const handled = useRef(0);
  useEffect(() => {
    if (dismissCount !== handled.current) {
      handled.current = dismissCount;
      phase.current = 'closed';
    }
    sync();
  }, [open, dismissCount, sync]);

  const changed = useCallback(
    (index: number) => {
      if (index < 0 || phase.current !== 'opening') return;
      phase.current = 'open';
      sync();
    },
    [sync],
  );

  useEffect(() => {
    if (!open) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [open, onClose]);

  const dismissed = useCallback(() => {
    const own = phase.current === 'closing';
    setDismissCount((count) => count + 1);
    if (!own) onClose();
  }, [onClose]);

  const backdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        opacity={0.4}
        pressBehavior="close"
      />
    ),
    [],
  );

  const handle = useCallback(
    () => (
      <View style={styles.handleArea}>
        <View
          testID={testID ? `${testID}-handle` : 'sheet-handle'}
          style={[styles.handle, { backgroundColor: colors.edgeStrong }]}
        />
      </View>
    ),
    [colors.edgeStrong, testID],
  );

  const bodyStyle = { paddingBottom: insets.bottom + space.s };
  const content = (
    <Animated.View
      entering={reduceMotion ? FadeIn.duration(durations.base) : undefined}
      style={fill ? { minHeight: maxContent - HANDLE_AREA - bodyStyle.paddingBottom } : undefined}
    >
      {title ? (
        <Text
          accessibilityRole="header"
          {...chromeText}
          style={[type.title, styles.title, { color: colors.ink }]}
        >
          {title}
        </Text>
      ) : null}
      {children}
    </Animated.View>
  );

  return (
    <BottomSheetModal
      ref={modal}
      enableDynamicSizing
      maxDynamicContentSize={maxContent}
      enablePanDownToClose
      onChange={changed}
      onDismiss={dismissed}
      backdropComponent={backdrop}
      handleComponent={handle}
      backgroundStyle={{
        backgroundColor: colors.panel,
        borderTopLeftRadius: radius.sheet,
        borderTopRightRadius: radius.sheet,
      }}
      animationConfigs={reduceMotion ? instantTiming : undefined}
      keyboardBehavior={keyboard ? 'interactive' : undefined}
      keyboardBlurBehavior={keyboard ? 'restore' : undefined}
      android_keyboardInputMode={keyboard ? 'adjustPan' : undefined}
    >
      {!open ? null : scroll ? (
        <BottomSheetScrollView testID={testID} contentContainerStyle={bodyStyle}>
          {content}
        </BottomSheetScrollView>
      ) : (
        <BottomSheetView testID={testID} style={bodyStyle}>
          {content}
        </BottomSheetView>
      )}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  handleArea: { alignItems: 'center', paddingTop: space.s, paddingBottom: space.s },
  handle: { width: 40, height: HANDLE_HEIGHT, borderRadius: radius.pill }, // S1: 40 x 5 handle
  title: { paddingHorizontal: space.edge, paddingBottom: space.s },
});
