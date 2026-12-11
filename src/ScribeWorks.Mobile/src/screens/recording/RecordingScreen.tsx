import { StyleSheet, Text, View } from 'react-native';
import { fonts, useTheme } from '../../theme';
import { screenTestIds } from '../screenTestIds';
import { CleanupTabAccessory } from './CleanupTabAccessory';
import { RecordingHeader } from './RecordingHeader';
import { RecordingNotices, TabNotices, TranscriptNotices } from './RecordingNotices';
import { RecordingPlayer } from './RecordingPlayer';
import { RecordingSheets } from './RecordingSheets';
import { RecordingTabs } from './RecordingTabs';
import { useRecordingPage } from './recordingPage';
import { SummaryTabAccessory } from './SummaryTabAccessory';
import { SummaryTab } from './summary/SummaryTab';
import { TranscriptPane } from './TranscriptPane';

// P4: the audio player, the transcript (tap a line to jump to it) and the ⋯ menu. It builds the page once and lays the
// regions out; each region reads what it needs from `page`.
export function RecordingScreen({ now = () => new Date() }: { now?: () => Date }) {
  const { colors } = useTheme();
  const state = useRecordingPage(now);

  if (state.kind === 'loading') {
    return (
      <View
        style={[styles.root, { backgroundColor: colors.ground }]}
        testID={screenTestIds.recording}
      />
    );
  }
  if (state.kind === 'missing') {
    return (
      <View
        style={[styles.root, styles.center, { backgroundColor: colors.ground }]}
        testID={screenTestIds.recording}
      >
        <Text style={{ color: colors.inkMuted, fontFamily: fonts.regular }}>
          This recording is not on the phone.
        </Text>
      </View>
    );
  }

  const { page } = state;
  return (
    <View
      style={[styles.root, { backgroundColor: colors.ground }]}
      testID={screenTestIds.recording}
    >
      <RecordingHeader page={page} />
      <RecordingNotices page={page} />
      <RecordingPlayer page={page} />
      <RecordingTabs
        tab={page.tab}
        onPick={page.pickTab}
        right={<SummaryTabAccessory page={page} />}
      />
      <TabNotices page={page} />
      {page.tab === 'summary' ? (
        <SummaryTab
          serverId={page.rec.serverId}
          card={page.summary.card}
          loading={page.summary.loading}
          onSeek={page.playFrom}
          speakers={page.speakersRecording?.speakers.rows}
        />
      ) : (
        <>
          <CleanupTabAccessory page={page} />
          <TranscriptNotices page={page} />
          <TranscriptPane page={page} />
        </>
      )}
      <RecordingSheets page={page} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 20, paddingTop: 8, gap: 14 },
  center: { alignItems: 'center', justifyContent: 'center' },
});
