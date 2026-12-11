/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { SourceKind } from '../../core/sources/types';
import { fonts, Icon, type IconName, useTheme } from '../../theme';
import { StatePill } from '../../theme/StatePill';
import { durationLabel } from '../home/recordingRows';
import { LockScreenTag } from '../shared/LockScreenTag';
import type { RecordingPage } from './recordingPage';
import { whenLabel } from './segmentLogic';

// The meta row's icon for where the recording came from.
const sourceIcons: Record<SourceKind, IconName> = { mic: 'mic', file: 'file', plaud: 'device' };

// The title row (or the rename field), the ⋯ button, the meta row and the stage pill.
export function RecordingHeader({ page }: { page: RecordingPage }) {
  const { colors } = useTheme();
  const { rec, renaming } = page;
  return (
    <>
      <View style={styles.header}>
        {renaming === null ? (
          <Text style={[styles.title, { color: colors.ink }]} numberOfLines={1}>
            {rec.title}
          </Text>
        ) : (
          <View style={styles.renameRow}>
            <TextInput
              testID="rename-input"
              value={renaming}
              onChangeText={page.setRenaming}
              autoFocus
              style={[styles.input, { color: colors.ink, borderColor: colors.edgeStrong }]}
            />
            <Pressable accessibilityRole="button" onPress={() => void page.saveRename()}>
              <Text style={{ color: colors.signalText, fontFamily: fonts.bold }}>Save</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                page.setRenaming(null);
                page.setRenameError(null);
              }}
            >
              <Text style={{ color: colors.inkMuted, fontFamily: fonts.regular }}>Cancel</Text>
            </Pressable>
          </View>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="More"
          onPress={page.toggleMenu}
          hitSlop={8}
        >
          <Icon name="more" color={colors.ink} size={28} />
        </Pressable>
      </View>
      {page.deleteError && (
        <Text testID="delete-error" style={{ color: colors.danger, fontFamily: fonts.regular }}>
          {`Couldn't delete this recording. ${page.deleteError}`}
        </Text>
      )}
      {page.renameError && (
        <Text style={{ color: colors.danger, fontFamily: fonts.regular }}>{page.renameError}</Text>
      )}

      <View style={[styles.metaRow, rec.startedFrom === 'lockScreen' && styles.metaRowWrap]}>
        <Icon name={sourceIcons[rec.sourceKind]} color={colors.inkMuted} size={18} />
        <Text
          style={[styles.meta, styles.metaSource, { color: colors.inkMuted }]}
          numberOfLines={1}
        >
          {rec.sourceName}
        </Text>
        {rec.startedFrom === 'lockScreen' && <LockScreenTag />}
        <Text style={[styles.meta, { color: colors.inkMuted }]} numberOfLines={1}>
          {whenLabel(rec.recordedAt, page.now())}
        </Text>
        <Text style={[styles.meta, { color: colors.inkMuted }]} numberOfLines={1}>
          {durationLabel(rec.durationMs)}
        </Text>
      </View>
      <View style={styles.pillRow}>
        <StatePill
          stage={rec.stage}
          progress={rec.progress}
          waitingForModel={page.waitingForModel}
          failedIn={rec.error?.stage}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 24, lineHeight: 30, fontFamily: fonts.bold },
  renameRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  input: { flex: 1, borderWidth: 1, borderRadius: 8, padding: 8, fontSize: 17 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  meta: { fontSize: 15, lineHeight: 18, fontFamily: fonts.regular, flexShrink: 0 },
  metaRowWrap: { flexWrap: 'wrap', rowGap: 2 },
  metaSource: { flexShrink: 1 },
  pillRow: { flexDirection: 'row', marginTop: -6 },
});
