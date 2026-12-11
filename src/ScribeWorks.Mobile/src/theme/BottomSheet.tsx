import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetScrollView,
  BottomSheetView,
  useBottomSheetTimingConfigs,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';
import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { BackHandler, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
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
  // Inputs inside are BottomSheetTextInput; the content stays above the keyboard.
  keyboard?: boolean;
  testID?: string;
};

// The one bottom sheet of the app (C5, D7): sized to its content up to 90% of the screen, a tap on the backdrop, a drag
// down and the Android back button close it. Under Reduce Motion it fades in place.
export function BottomSheet({
  open,
  onClose,
  title,
  children,
  scroll,
  keyboard,
  testID,
}: BottomSheetProps) {
  const { colors } = useTheme();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const instantTiming = useBottomSheetTimingConfigs({ duration: 0, easing: easeOut });
  const modal = useRef<React.ComponentRef<typeof BottomSheetModal>>(null);
  // True from present() until the sheet is dismissed; separates our own dismiss() from the person's.
  const shown = useRef(false);

  useEffect(() => {
    if (open) {
      shown.current = true;
      modal.current?.present();
    } else if (shown.current) {
      shown.current = false;
      modal.current?.dismiss();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [open, onClose]);

  const dismissed = useCallback(() => {
    if (!shown.current) return;
    shown.current = false;
    onClose();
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
    <Animated.View entering={reduceMotion ? FadeIn.duration(durations.base) : undefined}>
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
      maxDynamicContentSize={Math.round(height * 0.9)}
      enablePanDownToClose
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
      android_keyboardInputMode={keyboard ? 'adjustResize' : undefined}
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
  handle: { width: 40, height: 5, borderRadius: radius.pill }, // S1: 40 x 5 handle
  title: { paddingHorizontal: space.edge, paddingBottom: space.s },
});
