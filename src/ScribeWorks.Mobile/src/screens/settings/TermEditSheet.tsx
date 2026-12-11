import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  BottomSheet,
  Button,
  chromeText,
  fonts,
  radius,
  size,
  space,
  type,
  useTheme,
} from '../../theme';

// A bottom sheet for adding or changing one of your words (S3). `initial` is null when adding. onSave resolves when the
// server has the change, or rejects with the message to show; the sheet stays open on a failure so nothing is lost.
export function TermEditSheet({
  open,
  initial,
  onSave,
  onClose,
}: {
  open: boolean;
  initial: { writeAs: string; heardAs: string[] } | null;
  onSave: (writeAs: string, heardAs: string[]) => Promise<void>;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const [writeAs, setWriteAs] = useState(initial?.writeAs ?? '');
  const [heardAs, setHeardAs] = useState(initial?.heardAs.join(', ') ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const word = writeAs.trim();
    if (!word) {
      setError('Write the word the way it should appear.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(
        word,
        heardAs
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The word was not saved.');
    }
    setSaving(false);
  };

  const label = [type.small, { color: colors.ink, fontFamily: fonts.bold }];
  const input = [
    type.body,
    styles.input,
    { color: colors.ink, borderColor: colors.edgeStrong, backgroundColor: colors.panel },
  ];
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={initial ? 'Edit word' : 'Add a word'}
      keyboard
      testID="term-edit-sheet"
    >
      <View style={styles.form}>
        <Text {...chromeText} style={label}>
          Write as
        </Text>
        <BottomSheetTextInput
          accessibilityLabel="Write as"
          style={input}
          value={writeAs}
          onChangeText={setWriteAs}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Text {...chromeText} style={label}>
          Heard as, separated by commas
        </Text>
        <BottomSheetTextInput
          accessibilityLabel="Heard as"
          style={input}
          value={heardAs}
          onChangeText={setHeardAs}
          autoCapitalize="none"
          autoCorrect={false}
        />
        {error ? <Text style={[type.small, { color: colors.danger }]}>{error}</Text> : null}
        <Button label="Save" variant="primary" busy={saving} onPress={() => void save()} />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  form: { paddingHorizontal: space.edge, gap: space.xs },
  input: {
    height: size.button,
    paddingHorizontal: space.m,
    borderWidth: 1,
    borderRadius: radius.control, // S3: 44 high, 10 dp radius
    marginBottom: space.s,
  },
});
