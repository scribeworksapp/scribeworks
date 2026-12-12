import { useMemo } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import type { SourceKind } from '../../core/sources/types';
import type { PipelineStage } from '../../core/recordings/types';
import { Button, chromeText, Icon, type IconName, space, type, useTheme } from '../../theme';
import { StatePill } from '../../theme/StatePill';
import { durationLabel } from '../home/recordingRows';
import { LockScreenTag } from '../shared/LockScreenTag';
import { heardNames } from './languages/languageSummary';
import type { RecordingPage } from './recordingPage';
import type { RecordingPreview } from './recordingPreview';
import { whenLabel } from './segmentLogic';

// The meta row's icon for where the recording came from.
const sourceIcons: Record<SourceKind, IconName> = { mic: 'mic', file: 'file', plaud: 'device' };

type MetaLineProps = {
  sourceKind: SourceKind;
  sourceName: string;
  lockScreen: boolean;
  when: string;
  length: string;
  // "English, Thai", after the length; none when the lines don't say.
  languages?: string | null;
  stage: PipelineStage;
  progress: number;
  waitingForModel: boolean;
  failedIn?: string;
};

// P4: one line (14 dp source icon, source, lock-screen tag, when, length, all type.small) ending in the state pill.
function MetaLine(p: MetaLineProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.metaRow} testID="recording-meta">
      <Icon name={sourceIcons[p.sourceKind]} color={colors.inkMuted} size={14} />
      <Text
        {...chromeText}
        style={[styles.meta, styles.metaSource, { color: colors.inkMuted }]}
        numberOfLines={1}
      >
        {p.sourceName}
      </Text>
      {p.lockScreen && <LockScreenTag textStyle={type.small} />}
      <Text {...chromeText} style={[styles.meta, { color: colors.inkMuted }]} numberOfLines={1}>
        {p.when}
      </Text>
      <Text {...chromeText} style={[styles.meta, { color: colors.inkMuted }]} numberOfLines={1}>
        {p.length}
      </Text>
      {p.languages ? (
        <Text
          {...chromeText}
          style={[styles.meta, { color: colors.inkMuted }]}
          numberOfLines={1}
          testID="recording-meta-languages"
        >
          {`· ${p.languages}`}
        </Text>
      ) : null}
      <View style={styles.pill}>
        <StatePill
          stage={p.stage}
          progress={p.progress}
          waitingForModel={p.waitingForModel}
          failedIn={p.failedIn}
        />
      </View>
    </View>
  );
}

// The rename field under the nav bar, the delete and rename errors, and the meta line. The title itself is in the nav bar.
export function RecordingHeader({ page }: { page: RecordingPage }) {
  const { colors } = useTheme();
  const { rec, renaming } = page;
  const languages = useMemo(() => heardNames(page.segments), [page.segments]);
  return (
    <View style={styles.header}>
      {renaming !== null && (
        <View style={styles.renameRow}>
          <TextInput
            testID="rename-input"
            value={renaming}
            onChangeText={page.setRenaming}
            autoFocus
            style={[styles.input, type.body, { color: colors.ink, borderColor: colors.edgeStrong }]}
          />
          <Button
            label="Save"
            size="small"
            variant="primary"
            onPress={() => void page.saveRename()}
          />
          <Button
            label="Cancel"
            size="small"
            variant="quiet"
            onPress={() => {
              page.setRenaming(null);
              page.setRenameError(null);
            }}
          />
        </View>
      )}
      {page.deleteError && (
        <Text testID="delete-error" style={[type.body, { color: colors.danger }]}>
          {`Couldn't delete this recording. ${page.deleteError}`}
        </Text>
      )}
      {page.renameError && (
        <Text style={[type.body, { color: colors.danger }]}>{page.renameError}</Text>
      )}
      <MetaLine
        sourceKind={rec.sourceKind}
        sourceName={rec.sourceName}
        lockScreen={rec.startedFrom === 'lockScreen'}
        when={whenLabel(rec.recordedAt, page.now())}
        length={durationLabel(rec.durationMs)}
        languages={languages}
        stage={rec.stage}
        progress={rec.progress}
        waitingForModel={page.waitingForModel}
        failedIn={rec.error?.stage}
      />
    </View>
  );
}

// P4a: the same header from what the Recordings row passed, before the recording has loaded.
export function RecordingPreviewHeader({ preview }: { preview: RecordingPreview }) {
  const progress = Number(preview.progress);
  return (
    <View style={styles.header}>
      <MetaLine
        sourceKind={preview.sourceKind}
        sourceName={preview.sourceName}
        lockScreen={false}
        when={preview.when}
        length={preview.duration}
        stage={preview.stage}
        progress={Number.isFinite(progress) ? progress : 0}
        waitingForModel={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { gap: space.s },
  renameRow: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  input: { flex: 1, borderWidth: 1, borderRadius: 8, padding: space.s },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  meta: { ...type.small, flexShrink: 0 },
  metaSource: { flexShrink: 1 },
  pill: { marginLeft: 'auto' },
});
