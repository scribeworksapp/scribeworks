import { Stack } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconButton, space, type, useTheme } from '../../theme';
import { screenTestIds } from '../screenTestIds';
import { CleanupTabAccessory } from './CleanupTabAccessory';
import { RecordingHeader, RecordingPreviewHeader } from './RecordingHeader';
import { RecordingNotices, TabNotices, TranscriptNotices } from './RecordingNotices';
import { RecordingPlayer } from './RecordingPlayer';
import { RecordingSheets } from './RecordingSheets';
import { RecordingTabs } from './RecordingTabs';
import { useRecordingPage } from './recordingPage';
import { SummaryTabAccessory } from './SummaryTabAccessory';
import { SummaryTab } from './summary/SummaryTab';
import { TranscriptPane } from './TranscriptPane';

// The widths (as a share of the line) of the placeholder bars, two per turn, as P4a draws them.
const placeholderWidths = ['92%', '68%', '86%', '42%', '94%', '78%', '70%', '88%', '62%', '84%'];

// Grey bars at the transcript line height, drawn until the recording loads (P4a).
function TranscriptPlaceholders() {
  const { colors } = useTheme();
  return (
    <View style={styles.placeholders} testID="transcript-placeholders">
      {placeholderWidths.map((width, i) => (
        <View
          key={i}
          style={[
            styles.bar,
            { width: width as `${number}%`, backgroundColor: colors.edge },
            i % 2 === 0 && styles.turnGap,
          ]}
        />
      ))}
    </View>
  );
}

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
            ) : (
              <CleanupTabAccessory page={page} />
            )
          }
        >
          {/* Everything under the tab row cross-fades when the tab changes (D6). */}
          <RecordingNotices page={page} />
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
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  // The region above the dock; it takes what the mini-player leaves.
  body: { flex: 1, paddingHorizontal: space.edge, paddingTop: space.s, gap: space.m },
  center: { alignItems: 'center', justifyContent: 'center' },
  placeholders: { paddingTop: space.s },
  // p4a-first-frame: 12 dp bars, one line (22 dp) apart.
  bar: { height: 12, borderRadius: 6, marginBottom: type.transcript.lineHeight - 12 },
  turnGap: { marginTop: space.m },
});
