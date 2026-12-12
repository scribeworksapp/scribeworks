import { StyleSheet, Text, View } from 'react-native';
import { playerClock } from '../../core/format/playerClock';
import { chromeText, IconButton, mono, size, space, type, useTheme } from '../../theme';
import type { RecordingPage } from './recordingPage';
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
        <View
          {...page.panHandlers}
          onLayout={(e) => page.setTrackWidth(e.nativeEvent.layout.width)}
          accessibilityRole="adjustable"
          accessibilityLabel="Seek"
          testID="recording-scrubber"
          style={styles.trackHit}
        >
          <View pointerEvents="none" style={[styles.track, { backgroundColor: colors.edge }]} />
          <View
            pointerEvents="none"
            style={[styles.fill, { backgroundColor: colors.ink, width: `${fraction * 100}%` }]}
          />
          <View
            pointerEvents="none"
            style={[styles.thumb, { backgroundColor: colors.ink, left: `${fraction * 100}%` }]}
          />
        </View>
        <View style={styles.times}>
          <Text {...chromeText} style={[styles.meta, { color: colors.inkMuted }]}>
            {playerClock(shownMs)}
          </Text>
          <Text {...chromeText} style={[styles.meta, { color: colors.inkMuted }]}>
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
  trackHit: { height: hitHeight, justifyContent: 'center' },
  track: { height: trackHeight, borderRadius: trackHeight / 2 },
  fill: { position: 'absolute', left: 0, height: trackHeight, borderRadius: trackHeight / 2 },
  thumb: {
    position: 'absolute',
    width: thumb,
    height: thumb,
    borderRadius: thumb / 2,
    marginLeft: -thumb / 2,
  },
  meta: { ...type.meta, fontFamily: mono, flexShrink: 0 },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
});
