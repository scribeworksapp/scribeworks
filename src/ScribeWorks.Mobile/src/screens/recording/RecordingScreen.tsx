import { Stack } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconButton, space, type, useTheme } from '../../theme';
import { screenTestIds } from '../screenTestIds';
import { hasCleanText } from './cleanup/cleanSegments';
import { CleanupTabAccessory } from './CleanupTabAccessory';
import { DownloadFirstDialog } from './server/DownloadFirstDialog';
import { RecordingHeader, RecordingPreviewHeader } from './RecordingHeader';
import { RecordingNotices, TabNotices, TranscriptNotices } from './RecordingNotices';
import { RecordingPlayer } from './RecordingPlayer';
import { RecordingSheets } from './RecordingSheets';
import { RecordingTabs } from './RecordingTabs';
import { useRecordingPage } from './recordingPage';
import { SummaryTabAccessory } from './SummaryTabAccessory';
import { SummaryTab } from './summary/SummaryTab';
import { TranscriptPane } from './TranscriptPane';
import { TranscriptPlaceholders } from './TranscriptPlaceholders';

// P4: the title and ⋯ in the nav bar, the meta line, tabs, notices and the transcript, with the player docked at the
// bottom. It builds the page once and lays the regions out; each region reads what it needs from `page`.
export function RecordingScreen({ now = () => new Date() }: { now?: () => Date }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const state = useRecordingPage(now);

  if (state.kind === 'loading') {
    const { preview } = state;
    return (
      <View
        style={[styles.root, { backgroundColor: colors.ground, paddingBottom: insets.bottom }]}
        testID={screenTestIds.recording}
      >
        <Stack.Screen
          options={{
            title: preview?.title,
            headerRight: () => (
              <IconButton
                icon="more"
                accessibilityLabel="More"
                disabled
                onPress={() => undefined}
              />
            ),
          }}
        />
        <View style={styles.body}>
          {preview && <RecordingPreviewHeader preview={preview} />}
          {preview && <RecordingTabs tab="transcript" onPick={() => undefined} />}
          <TranscriptPlaceholders />
        </View>
      </View>
    );
  }
  if (state.kind === 'missing') {
    return (
      <View
        style={[
          styles.root,
          styles.center,
          { backgroundColor: colors.ground, paddingBottom: insets.bottom },
        ]}
        testID={screenTestIds.recording}
      >
        <Text style={[type.body, { color: colors.inkMuted }]}>
          This recording is not on the phone.
        </Text>
      </View>
    );
  }

  const { page } = state;
  const cleanText = hasCleanText(page.cleanup.view);
  return (
    <View
      style={[styles.root, { backgroundColor: colors.ground }]}
      testID={screenTestIds.recording}
    >
      <Stack.Screen
        options={{
          title: page.rec.title,
          headerRight: () => (
            <IconButton icon="more" accessibilityLabel="More" onPress={page.toggleMenu} />
          ),
        }}
      />
      <View style={styles.body}>
        <RecordingHeader page={page} />
        <RecordingTabs
          tab={page.tab}
          onPick={page.pickTab}
          right={
            page.tab === 'summary' ? (
              <SummaryTabAccessory page={page} />
            ) : cleanText ? undefined : (
              <CleanupTabAccessory page={page} />
            )
          }
        >
          {/* Everything under the tab row cross-fades when the tab changes (D6). */}
          <RecordingNotices page={page} />
          {page.tab === 'transcript' && cleanText ? (
            <View style={styles.version}>
              <CleanupTabAccessory page={page} />
            </View>
          ) : null}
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
              <TranscriptNotices page={page} />
              <TranscriptPane page={page} />
            </>
          )}
        </RecordingTabs>
      </View>
      {/* The stack leaves this route's bottom to it (routeRules docksBottom): the dock pads itself by the navigation
          bar's height, in the player's colour, so the player runs to the screen's edge. */}
      <View
        style={{
          paddingBottom: insets.bottom,
          backgroundColor: page.hasAudio ? colors.panel : undefined,
        }}
        testID="recording-dock"
      >
        <RecordingPlayer page={page} />
      </View>
      <RecordingSheets page={page} />
      <DownloadFirstDialog page={page} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  // The region above the dock; it takes what the mini-player leaves.
  body: { flex: 1, paddingHorizontal: space.edge, paddingTop: space.s, gap: space.m },
  version: { marginBottom: space.s },
  center: { alignItems: 'center', justifyContent: 'center' },
});
