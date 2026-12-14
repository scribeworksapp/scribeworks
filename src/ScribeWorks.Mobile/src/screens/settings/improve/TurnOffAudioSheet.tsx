import { StyleSheet, Text, View } from 'react-native';
import { BottomSheet, Button, space, type, useTheme } from '../../../theme';

export const turnOffAudioTestId = 'improve-turn-off-audio';

// P5: turning Upload audio off while the account has joined also turns Help improve transcription off (D23).
export function TurnOffAudioSheet({
  open,
  busy,
  onTurnBothOff,
  onKeep,
}: {
  open: boolean;
  busy: boolean;
  onTurnBothOff: () => void;
  onKeep: () => void;
}) {
  const { colors } = useTheme();
  return (
    <BottomSheet
      open={open}
      onClose={onKeep}
      title="Turn off Upload audio?"
      testID={turnOffAudioTestId}
    >
      <View style={styles.body}>
        <Text style={[type.body, { color: colors.ink }]}>
          This also turns off Help improve transcription for your whole account, because it needs
          the audio.
        </Text>
        <Text style={[type.body, { color: colors.ink }]}>
          The words you corrected stay corrected. Your recordings and corrections are left out of
          training until you turn both on again.
        </Text>
        <Button
          label="Turn both off"
          variant="primary"
          busy={busy}
          disabled={busy}
          onPress={onTurnBothOff}
        />
        <Button label="Keep both on" variant="quiet" disabled={busy} onPress={onKeep} />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: space.l, paddingBottom: space.l, gap: space.m },
});
