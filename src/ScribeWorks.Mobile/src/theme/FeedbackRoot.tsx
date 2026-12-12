import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { ToastProvider } from './Toast';

// The root of everything that gives feedback: gestures for the sheets and their provider, and the toast.
// ToastProvider wraps the sheet provider: sheets render in its portal host, so a row in a sheet can only reach a toast
// from outside it, and the toast then shows above an open sheet.
export function FeedbackRoot({ children }: { children: ReactNode }) {
  return (
    <GestureHandlerRootView style={styles.fill}>
      <ToastProvider>
        <BottomSheetModalProvider>{children}</BottomSheetModalProvider>
      </ToastProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
