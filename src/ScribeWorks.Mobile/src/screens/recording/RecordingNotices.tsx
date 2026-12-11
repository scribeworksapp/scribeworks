/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fonts, useTheme } from '../../theme';
import { IdentifyingLine } from './speakers/IdentifyingLine';
import { NoSpeakersNotice } from './speakers/NoSpeakersNotice';
import { PhoneSpeakersPanel } from './speakers/PhoneSpeakersPanel';
import { ProcessingSteps } from './speakers/ProcessingSteps';
import type { RecordingPage } from './recordingPage';

// The notices of today's page sit in three places, so this file exports one component for each place. Each takes only
// `page`. TODO: one banner replaces all three.

// Above the player: the "Already added" note and the failed row.
export function RecordingNotices({ page }: { page: RecordingPage }) {
  const { colors } = useTheme();
  const { rec } = page;
  return (
    <>
      {page.notice === 'already-added' && (
        <Text
          testID="already-added-note"
          style={[styles.addedNote, { color: colors.inkMuted, backgroundColor: colors.waitSoft }]}
        >
          Already added. This is the recording you added before.
        </Text>
      )}
      {rec.stage === 'failed' && (
        <View style={styles.stateRow}>
          <Text style={{ color: colors.danger, flex: 1, fontFamily: fonts.regular }}>
            {rec.error?.message}
          </Text>
          <Pressable accessibilityRole="button" onPress={() => void page.retry()}>
            <Text style={{ color: colors.signalText, fontFamily: fonts.bold }}>Retry</Text>
          </Pressable>
        </View>
      )}
    </>
  );
}

// Under the tabs: "Summary copied" and the summary failure row.
export function TabNotices({ page }: { page: RecordingPage }) {
  const { colors } = useTheme();
  const { summary } = page;
  return (
    <>
      {page.copied && (
        <Text style={{ color: colors.inkMuted, fontFamily: fonts.regular }}>Summary copied</Text>
      )}
      {summary.failure && (
        <View style={styles.stateRow} testID="summary-retry">
          <Text style={{ color: colors.inkMuted, flex: 1, fontFamily: fonts.regular }}>
            {summary.failure === 'offline'
              ? "Can't reach your server, so the summary can't load."
              : "The summary couldn't be loaded."}
          </Text>
          <Pressable accessibilityRole="button" onPress={summary.retry}>
            <Text style={{ color: colors.signalText, fontFamily: fonts.bold }}>Try again</Text>
          </Pressable>
        </View>
      )}
    </>
  );
}

// On the Transcript tab, above the lines: processing steps, the phone's speakers panel and the speaker notices.
export function TranscriptNotices({ page }: { page: RecordingPage }) {
  const { colors } = useTheme();
  const { rec, speakersState, speakerView } = page;
  return (
    <>
      {page.phonePanelShowing ? null : (
        <ProcessingSteps rec={rec} waitingForModel={page.waitingForModel} />
      )}
      <PhoneSpeakersPanel
        rec={rec}
        playheadMs={page.playedMs}
        onSeek={page.seekToMs}
        onShowing={page.setPhonePanelShowing}
      />
      {(speakersState === 'needs_audio' || page.phoneFallback || page.retryProgress !== null) && (
        <NoSpeakersNotice
          hasLocalAudio={page.hasAudio}
          uploading={page.noticeUploading}
          onUploadOnce={() => void page.uploadAudioOnce()}
          tryAgain={
            page.canTryAgain
              ? {
                  progress: page.retryProgress,
                  error: page.retryError,
                  onPress: () => void page.startRetry(),
                }
              : undefined
          }
          speakers={rec.speakers}
        />
      )}
      {speakersState === 'needs_audio' && rec.error?.stage === 'upload' && !rec.audioUploaded && (
        <Text
          style={{ color: colors.danger, fontFamily: fonts.regular }}
          testID="audio-upload-failed"
        >
          The audio didn't upload. You can try again.
        </Text>
      )}
      {speakerView.failure && (
        <Text style={{ color: colors.danger, fontFamily: fonts.regular }} testID="speakers-failure">
          {speakerView.failure.kind === 'pending'
            ? 'Speakers will show once an admin approves this phone.'
            : "Speakers couldn't be loaded from your server."}
        </Text>
      )}
      {(speakersState === 'queued' ||
        speakersState === 'running' ||
        speakersState === 'failed') && <IdentifyingLine state={speakersState} />}
    </>
  );
}

const styles = StyleSheet.create({
  addedNote: { fontFamily: fonts.regular, fontSize: 15, borderRadius: 12, padding: 12 },
  stateRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
