import { StyleSheet, Text, View } from 'react-native';
import type { CleanupView } from '../../../core/cleanup/types';
import { chromeText, Icon, space, Tappable, type, useTheme } from '../../../theme';
import { cleanupQuietLabel } from '../recordingNotices';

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

// A run can only start again once nothing is running and a model is set up.
function canPickMode(view: CleanupView): boolean {
  return view.state !== 'queued' && view.state !== 'running' && view.state !== 'notSetUp';
}

// P12 and D4: clean-up's quiet label at the end of the row. A tap opens the mode menu, or says why there is none.
// What needs doing about clean-up is a banner, and while it runs it is the status line (recordingNotices.ts).
export function CleanupStatus({ view, onPickMode, onExplain, error = null }: CleanupStatusProps) {
  const { colors } = useTheme();
  if (!view) return null;
  const label = cleanupQuietLabel(view);
  const modeLabel = view.modes.find((m) => m.id === (view.mode ?? view.defaultMode))?.label ?? '';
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
