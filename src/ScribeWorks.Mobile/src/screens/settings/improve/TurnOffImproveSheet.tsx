import { StyleSheet, Text, View } from 'react-native';
import { BottomSheet, Button, space, type, useTheme } from '../../../theme';

export const turnOffImproveTestId = 'improve-turn-off';

// W3's words in a sheet (D27): turning Help improve transcription off, and that earlier corrections count again.
export function TurnOffImproveSheet({
  open,
  busy,
  onTurnOff,
  onKeep,
}: {
  open: boolean;
  busy: boolean;
  onTurnOff: () => void;
  onKeep: () => void;
}) {
  const { colors } = useTheme();
  return (
    <BottomSheet
      open={open}
      onClose={onKeep}
      title="Stop helping improve transcription?"
      testID={turnOffImproveTestId}
    >
      <View style={styles.body}>
        <Text style={[type.body, { color: colors.ink }]}>
          The words you corrected stay corrected in your transcripts. You won&apos;t be able to
          correct more.
        </Text>
        <Text style={[type.body, { color: colors.ink }]}>
          Your recordings and corrections are left out of the admin page and of all training from
          now on. If you turn this on again, they count again.
        </Text>
        <Button
          label="Turn off"
          variant="primary"
          busy={busy}
          disabled={busy}
          onPress={onTurnOff}
        />
        <Button label="Keep it on" variant="quiet" disabled={busy} onPress={onKeep} />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: space.l, paddingBottom: space.l, gap: space.m },
});
