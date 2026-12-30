import { StyleSheet, Text, View } from 'react-native';
import { modeLabelFor } from '../../../core/cleanup/modeLabel';
import type { CleanupView } from '../../../core/cleanup/types';
import { chromeText, Icon, space, Tappable, type, useTheme } from '../../../theme';
import { cleanupQuietLabel } from '../recordingNoticeModel';

export interface CleanupStatusProps {
  // Null while the view has not loaded.
  view: CleanupView | null;
  // The mode menu (ModeSheet) should open.
  onPickMode: () => void;
  // A label that can't be acted on was tapped: say why.
  onExplain: (reason: string) => void;
  // Why the last start failed, when it did.
  error?: string | null;
}

// A run can only start again from a state this build knows is at rest. A state it doesn't know offers nothing.
function canPickMode(view: CleanupView): boolean {
  return ['none', 'off', 'ready', 'partial', 'failed'].includes(view.state);
}

// P12 and D4: clean-up's quiet label at the end of the row. A tap opens the mode menu, or says why there is none.
// What needs doing about clean-up is a banner, and while it runs it is the status line (recordingNoticeModel.ts).
export function CleanupStatus({ view, onPickMode, onExplain, error = null }: CleanupStatusProps) {
  const { colors } = useTheme();
  if (!view) return null;
  const label = cleanupQuietLabel(view);
  const shown = view.mode ?? view.defaultMode;
  const modeLabel =
    shown === 'unknown'
      ? (view.card?.modeLabel ?? modeLabelFor(view.modes, shown) ?? '')
      : (modeLabelFor(view.modes, shown) ?? '');
  const pick = canPickMode(view);
  const reason = label?.reason;
  const actionable = pick || reason !== undefined;
  const bad = view.state === 'failed' || view.banner?.kind === 'partFailed';
  return (
    <View testID="cleanup-status" style={styles.root}>
      {label ? (
        <Tappable
          shape="row"
          disabled={!actionable}
          accessibilityRole="button"
          accessibilityLabel={pick ? `Clean-up mode: ${modeLabel}` : `Clean-up: ${label.text}`}
          onPress={pick ? onPickMode : () => reason && onExplain(reason)}
          style={styles.label}
        >
          <Text
            testID="cleanup-pill"
            style={[styles.text, { color: bad ? colors.danger : colors.inkMuted }]}
            {...chromeText}
          >
            {label.text}
          </Text>
          {actionable ? <Icon name="forward" color={colors.inkMuted} size={16} /> : null}
        </Tappable>
      ) : null}
      {error ? (
        <Text
          testID="cleanup-error"
          style={[styles.text, { color: colors.danger }]}
          {...chromeText}
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flexShrink: 1, alignItems: 'flex-end', gap: space.xs },
  label: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  text: { ...type.small },
});
