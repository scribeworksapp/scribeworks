// A static @gorhom/bottom-sheet. Parity proves a sheet's chrome and content: its content is drawn at the bottom of the
// phone over a 40% black backdrop once presented. Behaviour is jest's job (with the library's mock), motion and gestures
// the device checks'.
import {
  forwardRef,
  useImperativeHandle,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { ScrollView, StyleSheet, TextInput, View, type TextInputProps } from 'react-native-web';

export const BottomSheetModalProvider = ({ children }: { children?: ReactNode }) => <>{children}</>;

export interface BottomSheetModalMethods {
  present(): void;
  dismiss(): void;
}

// Mounted by its owner while a sheet is wanted; `present()` is also honoured for sheets that stay mounted.
export const BottomSheetModal = forwardRef<
  BottomSheetModalMethods,
  {
    children?: ReactNode;
    backgroundStyle?: object;
    handleComponent?: ComponentType | null;
    onDismiss?: () => void;
  }
>(function BottomSheetModal({ children, backgroundStyle, handleComponent: Handle }, ref) {
  const [presented, setPresented] = useState(false);
  useImperativeHandle(ref, () => ({
    present: () => setPresented(true),
    dismiss: () => setPresented(false),
  }));
  if (!presented) return null;
  // Portalled to the phone's frame, as the library portals to its provider: where the owner sits does not matter.
  return createPortal(
    <View style={styles.backdrop} pointerEvents="box-none">
      <View style={[styles.sheet, backgroundStyle]}>
        {Handle ? <Handle /> : null}
        {children}
      </View>
    </View>,
    document.getElementById('phone')!,
  );
});

export const BottomSheetView = ({
  children,
  style,
  testID,
}: {
  children?: ReactNode;
  style?: object;
  testID?: string;
}) => (
  <View testID={testID} style={style}>
    {children}
  </View>
);
// Timing configs are only read by the real library's animation.
export const useBottomSheetTimingConfigs = (config: object) => config;
export const BottomSheetScrollView = ({
  children,
  contentContainerStyle,
}: {
  children?: ReactNode;
  contentContainerStyle?: object;
}) => <ScrollView contentContainerStyle={contentContainerStyle}>{children}</ScrollView>;
export const BottomSheetTextInput = (props: TextInputProps) => <TextInput {...props} />;
// The backdrop is drawn by the modal itself, so this one draws nothing.
export const BottomSheetBackdrop = () => null;

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: 'hidden',
  },
});
