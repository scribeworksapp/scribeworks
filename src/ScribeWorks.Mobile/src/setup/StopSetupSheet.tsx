import { StyleSheet, View } from 'react-native';
import { BottomSheet, Button, space } from '../theme';

export interface StopSetupSheetProps {
  visible: boolean;
  onKeepGoing(): void;
  onStop(): void;
}

// The sheet that opens when the wizard is closed part-way (P9).
// TODO: the full P9 sheet (what is left and where to find it) replaces this minimal one.
export function StopSetupSheet({ visible, onKeepGoing, onStop }: StopSetupSheetProps) {
  return (
    <BottomSheet
      open={visible}
      onClose={onKeepGoing}
      title="Stop setting up?"
      testID="stop-setup-sheet"
    >
      <View style={styles.body}>
        <Button variant="primary" label="Keep going" onPress={onKeepGoing} />
        <Button variant="secondary" label="Stop for now" onPress={onStop} />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.m, paddingHorizontal: space.edge },
});
