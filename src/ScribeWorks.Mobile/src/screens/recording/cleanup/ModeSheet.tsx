/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-modal, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CleanupMode, CleanupView } from '../../../core/cleanup/types';
import { fonts, Icon, useTheme } from '../../../theme';

export interface ModeSheetProps {
  open: boolean;
  view: CleanupView | null;
  // Runs clean-up in that mode. Resolves to the error to show, or null when the server took it, which closes the sheet.
  onPick: (mode: CleanupMode) => Promise<string | null>;
  onClose: () => void;
}

// P12: the sheet that runs clean-up again in another mode (D9).
export function ModeSheet({ open, view, onPick, onClose }: ModeSheetProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setError(null);
  }, [open]);

  if (!open || !view) return null;
  const shown = view.mode ?? view.defaultMode;

  const pick = async (mode: CleanupMode) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const failed = await onPick(mode);
    setBusy(false);
    if (failed) setError(failed);
    else onClose();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop} testID="cleanup-mode-sheet">
        <Pressable
          accessibilityLabel="Close"
          accessibilityRole="button"
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.panel,
              borderColor: colors.edge,
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <Text style={[styles.title, { color: colors.ink }]}>Clean up again</Text>
          {view.modes.map((mode) => (
            <Pressable
              key={mode.id}
              accessibilityRole="button"
              accessibilityLabel={mode.label}
              disabled={busy}
              onPress={() => void pick(mode.id)}
              style={[styles.option, { borderColor: colors.edge }]}
            >
              <View style={styles.grow}>
                <Text style={[styles.label, { color: colors.ink }]}>
                  {mode.label}
                  {mode.isDefault ? ' · your default' : ''}
                </Text>
                <Text style={[styles.detail, { color: colors.inkMuted }]}>{mode.description}</Text>
              </View>
              {mode.id === shown && view.mode !== null ? (
                <Icon name="check" color={colors.ok} size={24} />
              ) : null}
            </Pressable>
          ))}
          {error && (
            <Text testID="cleanup-mode-error" style={[styles.error, { color: colors.danger }]}>
              {error}
            </Text>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1 },
  title: { fontFamily: fonts.bold, fontSize: 20, padding: 20 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    gap: 12,
    borderTopWidth: 1,
  },
  grow: { flex: 1 },
  label: { fontFamily: fonts.medium, fontSize: 18 },
  detail: { fontFamily: fonts.regular, fontSize: 16 },
  error: { fontFamily: fonts.regular, fontSize: 16, paddingHorizontal: 20, paddingTop: 8 },
});
