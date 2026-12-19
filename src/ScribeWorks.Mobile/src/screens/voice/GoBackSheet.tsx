import { useRef, useState, type FC } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ApiFailure } from '../../core/upload/RecordingsApi';
import type { SharedNamedView } from '../../core/voice/types';
import { voiceErrorCode } from '../../core/voice/voiceErrorCode';
import { BottomSheet, Button, space, type, useTheme } from '../../theme';
import { TickRow } from './TickRow';

export interface GoBackSheetProps {
  // 'own-only' is W8; 'delete' asks the same remove-my-name question before deleting the profile.
  kind: 'own-only' | 'delete';
  // Set while a match with the person stands; null offers no tick.
  named: SharedNamedView | null;
  // Said under the question when deleting.
  deleteLine?: string;
  // Does it; rejects with the failure, which the sheet shows.
  onConfirm(removeNames: boolean): Promise<void>;
  onClose(): void;
}

const lines: Record<string, string> = {
  voice_profiles_off: 'Voice profiles are off on this server.',
  no_profile: 'Your voice profile is not ready yet.',
};

function failureLine(error: unknown): string {
  if (error instanceof ApiFailure && error.kind === 'offline') {
    return "Couldn't send. Check your connection and try again.";
  }
  const code = voiceErrorCode(error);
  return (code && lines[code]) || "Couldn't do that. Try again.";
}

const ownOnlyQuestion = 'Go back to your recordings only?';
const ownOnlyLine =
  "From now on you're not named in your colleagues' recordings. Your voice profile stays and still names you in your own.";
const tickDetail =
  'You become "Speaker 2" there again. Names someone typed by hand stay, and so do summaries already written.';

// W8 on the phone: going back to My recordings only, or deleting, with the choice to take the person's name off the
// recordings where it was matched. The tick starts off.
export const GoBackSheet: FC<GoBackSheetProps> = ({
  kind,
  named,
  deleteLine,
  onConfirm,
  onClose,
}) => {
  const { colors } = useTheme();
  const [remove, setRemove] = useState(false);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const sendingNow = useRef(false);
  const deleting = kind === 'delete';

  const confirm = async () => {
    if (sendingNow.current) return;
    sendingNow.current = true;
    setSending(true);
    setFailure(null);
    try {
      await onConfirm(named !== null && remove);
    } catch (error) {
      setFailure(failureLine(error));
    } finally {
      sendingNow.current = false;
      setSending(false);
    }
  };

  return (
    <BottomSheet
      open
      onClose={onClose}
      title={deleting ? 'Delete your voice profile?' : ownOnlyQuestion}
      testID="go-back-sheet"
    >
      <View style={styles.content}>
        <Text style={[type.body, { color: colors.ink }]}>
          {deleting ? deleteLine : ownOnlyLine}
        </Text>
        {named ? (
          <TickRow
            label={named.removeLabel}
            detail={tickDetail}
            ticked={remove}
            onToggle={() => setRemove((on) => !on)}
          />
        ) : null}
        {failure ? (
          <Text accessibilityRole="alert" style={[type.body, { color: colors.danger }]}>
            {failure}
          </Text>
        ) : null}
        <View style={styles.buttons}>
          <View style={styles.button}>
            <Button variant="secondary" label="Cancel" onPress={onClose} />
          </View>
          <View style={styles.button}>
            <Button
              variant={deleting ? 'danger' : 'primary'}
              label={deleting ? 'Delete' : 'My recordings only'}
              busy={sending}
              onPress={() => void confirm()}
            />
          </View>
        </View>
      </View>
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.edge, gap: space.m },
  buttons: { flexDirection: 'row', gap: space.m },
  button: { flex: 1 },
});
