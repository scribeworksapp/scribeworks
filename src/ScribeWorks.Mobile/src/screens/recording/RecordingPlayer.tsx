import { StyleSheet, Text, View } from 'react-native';
import { playerClock } from '../../core/format/playerClock';
import { chromeText, IconButton, mono, size, space, type, useTheme } from '../../theme';
import type { RecordingPage } from './recordingPage';
import { ScrubberTrack } from './ScrubberTrack';
import { remainingLabel } from './segmentLogic';

const trackHeight = 3; // p4c: a thin scrubber
const thumb = 12; // p4c: the dot on the track
const hitHeight = 24;

// The 56 dp mini-player docked under the page (SCR-1133 D1), or the line saying the audio is only on the server.
export function RecordingPlayer({ page }: { page: RecordingPage }) {
  const { colors } = useTheme();
  const { rec, fraction, shownMs } = page;
  if (!page.hasAudio) {
    return (
      <Text style={[type.small, { color: colors.inkMuted }]} testID="audio-on-server">
        Audio is on your server
      </Text>
    );
  }
  return (
    <View
      style={[styles.player, { backgroundColor: colors.panel, borderColor: colors.edge }]}
      testID="recording-player"
    >
      <IconButton
        icon={page.isPlaying ? 'pause' : 'play'}
        accessibilityLabel={page.isPlaying ? 'Pause' : 'Play'}
        onPress={page.togglePlay}
        size={32}
      />
      <View style={styles.scrub}>
        <ScrubberTrack
          fraction={fraction}
          playing={page.isPlaying}
          dragging={page.dragging}
          durationMs={rec.durationMs}
          panHandlers={page.panHandlers}
          onWidth={page.setTrackWidth}
          color={colors.ink}
          trackColor={colors.edge}
          thumbSize={thumb}
          trackHeight={trackHeight}
          hitHeight={hitHeight}
        />
        <View style={styles.times}>
          <Text
            {...chromeText}
            style={[styles.meta, { color: colors.inkMuted }]}
            testID="player-elapsed"
          >
            {playerClock(shownMs)}
          </Text>
          <Text
            {...chromeText}
            style={[styles.meta, { color: colors.inkMuted }]}
            testID="player-remaining"
          >
            {remainingLabel(shownMs, rec.durationMs)}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  player: {
    height: size.miniPlayer,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space.edge,
  },
  scrub: { flex: 1, justifyContent: 'center' },
  meta: { ...type.meta, fontFamily: mono, flexShrink: 0 },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
});
