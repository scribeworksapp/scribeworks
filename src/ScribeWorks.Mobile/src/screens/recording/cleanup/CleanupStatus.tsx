/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { CleanupAction, CleanupBanner, CleanupView } from '../../../core/cleanup/types';
import { fonts, useTheme } from '../../../theme';

export interface CleanupStatusProps {
  // Null while the view has not loaded.
  view: CleanupView | null;
  // The banner's action button was pressed.
  onAction: (action: CleanupAction) => void;
  // The mode menu (ModeSheet) should open.
  onPickMode: () => void;
  // Why the last start failed, when it did.
  error?: string | null;
}

// A run can only start again once nothing is running and a model is set up.
function canPickMode(view: CleanupView): boolean {
  return view.state !== 'queued' && view.state !== 'running' && view.state !== 'notSetUp';
}

// P12: the state pill, the mode button and the banner above the transcript.
export function CleanupStatus({ view, onAction, onPickMode, error = null }: CleanupStatusProps) {
  const { colors } = useTheme();
  if (!view) return null;
  const modeLabel = view.modes.find((m) => m.id === (view.mode ?? view.defaultMode))?.label ?? '';
  const banner: CleanupBanner | null = view.banner;
  // Setting up the model is done on the web, so the phone shows the words and no button.
  const action = banner?.action && banner.action.kind !== 'setUp' ? banner.action : null;
  const bad = view.state === 'failed' || banner?.kind === 'partFailed';
  return (
    <View testID="cleanup-status" style={styles.root}>
      <View style={styles.row}>
        <Text
          testID="cleanup-pill"
          style={[styles.pill, { color: bad ? colors.danger : colors.inkMuted }]}
        >
          {view.pillLabel}
        </Text>
        {canPickMode(view) && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Clean-up mode: ${modeLabel}`}
            onPress={onPickMode}
            style={[styles.mode, { borderColor: colors.edgeStrong }]}
          >
            <Text style={{ color: colors.ink, fontFamily: fonts.bold, fontSize: 17 }}>
              {modeLabel} ▾
            </Text>
          </Pressable>
        )}
      </View>
      {banner && (
        <View
          testID="cleanup-banner"
          style={[
            styles.banner,
            { backgroundColor: bad ? colors.dangerSoft : colors.panel, borderColor: colors.edge },
          ]}
        >
          <Text style={{ color: colors.ink, fontFamily: fonts.semibold, fontSize: 16 }}>
            {banner.title}
          </Text>
          <Text style={{ color: colors.inkMuted, fontFamily: fonts.regular, fontSize: 15 }}>
            {banner.text}
          </Text>
          {action && (
            <Pressable
              accessibilityRole="button"
              onPress={() => onAction(action)}
              style={styles.action}
            >
              <Text style={{ color: colors.signalText, fontFamily: fonts.bold, fontSize: 16 }}>
                {action.label}
              </Text>
            </Pressable>
          )}
        </View>
      )}
      {error && (
        <Text testID="cleanup-error" style={{ color: colors.danger, fontFamily: fonts.regular }}>
          {error}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pill: { fontFamily: fonts.semibold, fontSize: 16, flexShrink: 1 },
  mode: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 },
  banner: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 4 },
  action: { alignSelf: 'flex-start', paddingVertical: 6 },
});
