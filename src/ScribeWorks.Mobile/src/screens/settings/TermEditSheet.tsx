/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-modal, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { fonts, useTheme } from '../../theme';

// A bottom sheet for adding or changing one of your words. `initial` is null when adding. onSave resolves when the
// server has the change, or rejects with the message to show; the sheet stays open on a failure so nothing is lost.
export function TermEditSheet({
  initial,
  onSave,
  onClose,
}: {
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
      setSaving(false);
    }
  };

  const input = [styles.input, { color: colors.ink, borderColor: colors.edgeStrong }];
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable
          accessibilityLabel="Close"
          accessibilityRole="button"
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
        <View style={[styles.sheet, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
          <Text style={[styles.title, { color: colors.ink }]}>
            {initial ? 'Edit word' : 'Add a word'}
          </Text>
          <Text style={[styles.label, { color: colors.inkMuted }]}>Write as</Text>
          <TextInput
            accessibilityLabel="Write as"
            style={input}
            value={writeAs}
            onChangeText={setWriteAs}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Text style={[styles.label, { color: colors.inkMuted }]}>
            Heard as, separated by commas
          </Text>
          <TextInput
            accessibilityLabel="Heard as"
            style={input}
            value={heardAs}
            onChangeText={setHeardAs}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
          <Pressable
            accessibilityRole="button"
            disabled={saving}
            style={[styles.button, { backgroundColor: colors.signal }]}
            onPress={() => void save()}
          >
            <Text style={{ color: colors.signalInk, fontFamily: fonts.semibold, fontSize: 17 }}>
              Save
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    padding: 20,
    gap: 8,
  },
  title: { fontFamily: fonts.bold, fontSize: 20, marginBottom: 8 },
  label: { fontFamily: fonts.medium, fontSize: 14 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: fonts.regular,
    fontSize: 17,
  },
  button: { marginTop: 8, padding: 14, borderRadius: 10, alignItems: 'center' },
});
