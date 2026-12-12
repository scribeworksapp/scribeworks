import { StyleSheet, Text, View } from 'react-native';
import { BottomSheet, Button, space, type, useTheme } from '../theme';

export interface StopSetupSheetProps {
  visible: boolean;
  onKeepGoing(): void;
  onStop(): void;
}

// P9: the sheet that opens when the wizard is closed part-way.
export function StopSetupSheet({ visible, onKeepGoing, onStop }: StopSetupSheetProps) {
  const { colors } = useTheme();
  return (
    <BottomSheet
      open={visible}
      onClose={onKeepGoing}
      title="Stop setting up?"
      testID="stop-setup-sheet"
    >
      <View style={styles.body}>
        <Text style={[type.body, { color: colors.inkMuted }]}>
          What you&apos;ve picked so far is saved. The other steps wait on your Recordings list, and
          you can find them in Settings any time.
        </Text>
        <Button variant="primary" label="Keep going" onPress={onKeepGoing} />
        <Button variant="secondary" label="Stop for now" onPress={onStop} />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.m, paddingHorizontal: space.edge },
});
