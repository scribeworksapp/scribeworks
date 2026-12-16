import { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import type { CleanupMode, CleanupView } from '../../../core/cleanup/types';
import { BottomSheet, chromeText, SheetOption, space, type, useTheme } from '../../../theme';

export interface ModeSheetProps {
  open: boolean;
  view: CleanupView | null;
  // Runs clean-up in that mode. Resolves to the error to show, or null when the server took it, which closes the sheet.
  onPick: (mode: CleanupMode) => Promise<string | null>;
  onClose: () => void;
}

// P12: the sheet that runs clean-up again in another mode (D9), a picker sheet (S2).
export function ModeSheet({ open, view, onPick, onClose }: ModeSheetProps) {
  const { colors } = useTheme();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setError(null);
  }, [open]);

  const shown = view ? (view.mode ?? view.defaultMode) : null;
  // A mode this build doesn't know can't be sent, so it isn't offered, and when it is the current one nothing is ticked.
  const options = (view?.modes ?? []).flatMap((m) =>
    m.id === 'unknown' ? [] : [{ ...m, id: m.id }],
  );

  // A second pick while the first runs is ignored.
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
    <BottomSheet
      open={open && view !== null}
      onClose={onClose}
      title="Clean up again"
      testID="cleanup-mode-sheet"
      scroll
    >
      {options.map((mode) => (
        <SheetOption
          key={mode.id}
          label={`${mode.label}${mode.isDefault ? ' · your default' : ''}`}
          detail={mode.description}
          selected={mode.id === shown && view?.mode !== null}
          onPress={() => void pick(mode.id)}
        />
      ))}
      {error && (
        <Text
          testID="cleanup-mode-error"
          {...chromeText}
          style={[type.small, styles.error, { color: colors.danger }]}
        >
          {error}
        </Text>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  error: { paddingHorizontal: space.edge, paddingTop: space.s },
});
