/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { clockLabel } from '../../core/format/clockLabel';
import { fonts, Icon, useTheme } from '../../theme';
import type { RecordingPage } from './recordingPage';
import { remainingLabel } from './segmentLogic';

// The audio player, or the line saying the audio is only on the server.
export function RecordingPlayer({ page }: { page: RecordingPage }) {
  const { colors } = useTheme();
  const { rec, fraction, shownMs } = page;
  if (!page.hasAudio) {
    return (
      <Text style={{ color: colors.inkMuted, fontFamily: fonts.regular }} testID="audio-on-server">
        Audio is on your server
      </Text>
    );
  }
  return (
    <View
      style={[styles.player, { backgroundColor: colors.panel, borderColor: colors.edge }]}
      testID="recording-player"
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={page.isPlaying ? 'Pause' : 'Play'}
        onPress={page.togglePlay}
        style={[styles.playButton, { backgroundColor: colors.ink }]}
      >
        <Icon name={page.isPlaying ? 'pause' : 'play'} color={colors.ground} size={40} />
      </Pressable>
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
          <Text style={[styles.meta, { color: colors.ink }]}>{clockLabel(shownMs)}</Text>
          <Text style={[styles.meta, { color: colors.ink }]}>
            {remainingLabel(shownMs, rec.durationMs)}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  meta: { fontSize: 15, lineHeight: 18, fontFamily: fonts.regular, flexShrink: 0 },
  player: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    borderWidth: 1,
    borderRadius: 20,
    padding: 14,
  },
  playButton: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrub: { flex: 1, gap: 6 },
  trackHit: { height: 32, justifyContent: 'center' },
  track: { height: 6, borderRadius: 3 },
  fill: { position: 'absolute', left: 0, height: 6, borderRadius: 3 },
  thumb: { position: 'absolute', width: 22, height: 22, borderRadius: 11, marginLeft: -11 },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
});
