import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { File } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import type { LocalRecording, Segment } from '../../core/recordings/types';
import { useServices } from '../../services/ServicesProvider';
import { useTheme } from '../../theme';
import { StatePill } from '../../theme/StatePill';
import { durationLabel, rowMeta } from '../home/recordingRows';
import { screenTestIds } from '../screenTestIds';
import { activeSegmentIndex, retryStage, transcriptText } from './segmentLogic';

// P4: the audio player, the transcript (tap a line to jump to it) and the ⋯ menu.
export function RecordingScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { repo, pipeline } = useServices();
  const [rec, setRec] = useState<LocalRecording | undefined>();
  const [segments, setSegments] = useState<Segment[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameError, setRenameError] = useState<string | null>(null);
  const player = useAudioPlayer(rec?.audioUri ?? null);
  const status = useAudioPlayerStatus(player);

  useEffect(() => {
    let live = true;
    const load = () =>
      void Promise.all([repo.get(id), repo.segments(id)]).then(([row, segs]) => {
        if (!live) return;
        setRec(row);
        setSegments(segs);
      });
    load();
    const off = repo.subscribe(load);
    return () => {
      live = false;
      off();
    };
  }, [repo, id]);

  if (!rec || rec.deletedAt) {
    return (
      <View
        style={[styles.root, styles.center, { backgroundColor: colors.ground }]}
        testID={screenTestIds.recording}
      >
        <Text style={{ color: colors.inkMuted }}>This recording is not on the phone.</Text>
      </View>
    );
  }

  const hasAudio = rec.audioUri !== null;
  const playing = activeSegmentIndex(segments, (status.currentTime ?? 0) * 1000);

  const closeMenu = () => setMenuOpen(false);

  const saveRename = async () => {
    try {
      await repo.rename(rec.id, renaming ?? '');
      setRenaming(null);
      setRenameError(null);
    } catch (error) {
      setRenameError(error instanceof Error ? error.message : String(error));
    }
  };

  const transcribeAgain = async () => {
    closeMenu();
    await repo.clearSegments(rec.id);
    await repo.update(rec.id, { stage: 'queued', progress: 0, error: undefined });
    pipeline.kick();
  };

  const retry = async () => {
    await repo.update(rec.id, {
      stage: retryStage(rec.error?.stage),
      progress: 0,
      error: undefined,
    });
    pipeline.kick();
  };

  const remove = async () => {
    await repo.softDelete(rec.id);
    if (rec.audioUri) {
      const file = new File(rec.audioUri);
      if (file.exists) file.delete();
    }
    router.back();
  };

  const confirmDelete = () => {
    closeMenu();
    Alert.alert(
      'Delete this recording?',
      'It is removed from this phone. Any copy on your server stays until you delete it on the web.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => void remove() },
      ],
    );
  };

  const share = () => {
    closeMenu();
    void Share.share({ message: transcriptText(rec.title, segments) });
  };

  const menu: { label: string; onPress: () => void; hidden?: boolean }[] = [
    {
      label: 'Rename',
      onPress: () => {
        closeMenu();
        setRenaming(rec.title);
      },
    },
    { label: 'Share transcript', onPress: share, hidden: segments.length === 0 },
    { label: 'Transcribe again', onPress: () => void transcribeAgain(), hidden: !hasAudio },
    { label: 'Delete', onPress: confirmDelete },
  ];

  return (
    <View
      style={[styles.root, { backgroundColor: colors.ground }]}
      testID={screenTestIds.recording}
    >
      <View style={styles.header}>
        <View style={styles.headerText}>
          {renaming === null ? (
            <Text style={[styles.title, { color: colors.ink }]} numberOfLines={2}>
              {rec.title}
            </Text>
          ) : (
            <View style={styles.renameRow}>
              <TextInput
                testID="rename-input"
                value={renaming}
                onChangeText={setRenaming}
                autoFocus
                style={[styles.input, { color: colors.ink, borderColor: colors.edgeStrong }]}
              />
              <Pressable accessibilityRole="button" onPress={() => void saveRename()}>
                <Text style={{ color: colors.signalText, fontWeight: '700' }}>Save</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setRenaming(null);
                  setRenameError(null);
                }}
              >
                <Text style={{ color: colors.inkMuted }}>Cancel</Text>
              </Pressable>
            </View>
          )}
          {renameError && <Text style={{ color: colors.danger }}>{renameError}</Text>}
          <Text style={{ color: colors.inkMuted }}>{rowMeta(rec)}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="More"
          onPress={() => setMenuOpen((open) => !open)}
          style={styles.more}
        >
          <Text style={[styles.moreGlyph, { color: colors.ink }]}>⋯</Text>
        </Pressable>
      </View>

      {menuOpen && (
        <View
          style={[styles.menu, { backgroundColor: colors.panel, borderColor: colors.edge }]}
          testID="recording-menu"
        >
          {menu
            .filter((item) => !item.hidden)
            .map((item) => (
              <Pressable
                key={item.label}
                accessibilityRole="button"
                onPress={item.onPress}
                style={styles.menuItem}
              >
                <Text
                  style={{
                    color: item.label === 'Delete' ? colors.danger : colors.ink,
                    fontWeight: '600',
                  }}
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
        </View>
      )}

      <View style={styles.stateRow}>
        <StatePill stage={rec.stage} progress={rec.progress} />
        {rec.stage === 'failed' && (
          <>
            <Text style={{ color: colors.danger, flex: 1 }}>{rec.error?.message}</Text>
            <Pressable accessibilityRole="button" onPress={() => void retry()}>
              <Text style={{ color: colors.signalText, fontWeight: '700' }}>Retry</Text>
            </Pressable>
          </>
        )}
      </View>

      {hasAudio ? (
        <View
          style={[styles.player, { backgroundColor: colors.panel, borderColor: colors.edge }]}
          testID="recording-player"
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={status.playing ? 'Pause' : 'Play'}
            onPress={() => (status.playing ? player.pause() : player.play())}
          >
            <Text style={{ color: colors.ink, fontWeight: '700' }}>
              {status.playing ? 'Pause' : 'Play'}
            </Text>
          </Pressable>
          <Text style={{ color: colors.inkMuted }}>
            {durationLabel((status.currentTime ?? 0) * 1000)} / {durationLabel(rec.durationMs)}
          </Text>
        </View>
      ) : (
        <Text style={{ color: colors.inkMuted }} testID="audio-on-server">
          Audio is on your server
        </Text>
      )}

      <FlatList
        data={segments}
        keyExtractor={(s) => String(s.startMs)}
        extraData={playing}
        ListEmptyComponent={
          <Text style={{ color: colors.inkMuted }}>No transcript on the phone yet.</Text>
        }
        renderItem={({ item, index }) => (
          <Pressable
            testID={`segment-${index}`}
            accessibilityRole="button"
            accessibilityState={{ selected: index === playing }}
            onPress={() => void player.seekTo(item.startMs / 1000)}
            style={[
              styles.segment,
              index === playing && { backgroundColor: colors.panel, borderColor: colors.signal },
            ]}
          >
            <Text style={[styles.time, { color: colors.inkMuted }]}>
              {durationLabel(item.startMs)}
            </Text>
            <Text style={{ color: colors.ink, flex: 1 }}>{item.text}</Text>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: 16, gap: 12 },
  center: { alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  headerText: { flex: 1, gap: 4 },
  title: { fontSize: 22, fontWeight: '800' },
  renameRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  input: { flex: 1, borderWidth: 1, borderRadius: 8, padding: 8, fontSize: 17 },
  more: { padding: 8 },
  moreGlyph: { fontSize: 24, fontWeight: '800' },
  menu: { borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  menuItem: { padding: 14 },
  stateRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  player: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
  },
  segment: {
    flexDirection: 'row',
    gap: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: 'transparent',
    borderRadius: 8,
  },
  time: { width: 44, fontVariant: ['tabular-nums'] },
});
