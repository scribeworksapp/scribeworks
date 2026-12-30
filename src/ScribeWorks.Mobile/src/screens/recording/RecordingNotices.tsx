import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Banner, BottomSheet, space, StatusLine, useHaptics } from '../../theme';
import { ServerFailedCard } from './ServerFailedCard';
import { TranscriptPlaceholders } from './TranscriptPlaceholders';
import { NoticeSheet } from './NoticeSheet';
import { NoticeToast } from './NoticeToast';
import { PhoneSpeakersPanel } from './speakers/PhoneSpeakersPanel';
import { ProcessingSteps } from './speakers/ProcessingSteps';
import type { RecordingPage } from './recordingPage';
import {
  recordingNotices,
  type NoticeAction,
  type NoticeInput,
  serverRunInput,
  type RecordingNotice,
} from './recordingNoticeModel';

// D3: what the app is doing is one status line, what needs the person is one banner. The page's notices sit in the
// three places the screen renders them: above the player (the toast and the success haptic, nothing to draw), under the
// tabs (the status line and the banner) and on the Transcript tab (the phone's speakers panel).

function inputFrom(page: RecordingPage): NoticeInput {
  const { rec, speakerView } = page;
  return {
    // While the phone owes the server a new transcript, the work is the phone's again.
    onServer: Boolean(rec.serverId) && !rec.transcriptPending,
    stage: rec.stage,
    progress: rec.progress,
    error: rec.error,
    audioUploaded: rec.audioUploaded,
    hasAudio: page.hasAudio,
    waitingForModel: page.waitingForModel,
    phoneSpeakers: rec.speakers,
    speakersState: page.speakersState,
    serverSpeakersPct: page.speakersRecording?.speakers.progressPct ?? null,
    speakersFailure: speakerView.failure
      ? speakerView.failure.kind === 'pending'
        ? 'pending'
        : 'other'
      : null,
    phoneFallback: page.phoneFallback,
    noticeUploading: page.noticeUploading,
    retryProgress: page.retryProgress,
    retryError: page.retryError,
    canTryAgain: page.canTryAgain,
    summaryFailure: page.summary.failure,
    cleanup: page.cleanup.view,
    onTranscript: page.tab === 'transcript',
    serverRun: serverRunInput(rec),
  };
}

// Above the player: "Already added" as a toast, and the success haptic when the transcript is ready or the upload is
// done while this recording is open.
export function RecordingNotices({ page }: { page: RecordingPage }) {
  const haptics = useHaptics();
  const [added, setAdded] = useState(page.notice === 'already-added');
  const stage = useRef(page.rec.stage);
  useEffect(() => {
    const was = stage.current;
    stage.current = page.rec.stage;
    const arrived = page.rec.stage === 'transcribed' || page.rec.stage === 'uploaded';
    if (was !== page.rec.stage && arrived && page.focused) haptics.play('success');
  }, [page.rec.stage, page.focused, haptics]);
  return added ? (
    <NoticeToast
      text="Already added. This is the recording you added before."
      onDone={() => setAdded(false)}
    />
  ) : null;
}

// Under the tabs: the status line, the banner with +N, and the sheets they open.
export function TabNotices({ page }: { page: RecordingPage }) {
  const model = recordingNotices(inputFrom(page));
  const [stepsOpen, setStepsOpen] = useState(false);
  const [noticesOpen, setNoticesOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  // State updates after the render; two presses in one tick would both see busyId null, so the ref is the guard.
  const busyRef = useRef(false);
  const [copiedShown, setCopiedShown] = useState(false);
  const copiedBefore = useRef(false);
  useEffect(() => {
    if (page.copied && !copiedBefore.current) setCopiedShown(true);
    copiedBefore.current = page.copied;
  }, [page.copied]);

  const handlers: Record<NoticeAction['kind'], (action: NoticeAction) => unknown> = {
    retry: () => page.retry(),
    uploadAudio: () => page.uploadAudioOnce(),
    tryAgainSpeakers: () => page.startRetry(),
    summaryRetry: () => page.summary.retry(),
    cleanupRetry: (a) =>
      page.cleanup.start(a.partIndex == null ? undefined : { partIndex: a.partIndex }),
    cleanupRetryPart: (a) =>
      page.cleanup.start(a.partIndex == null ? undefined : { partIndex: a.partIndex }),
    cleanupAgain: (a) =>
      page.cleanup.start(a.partIndex == null ? undefined : { partIndex: a.partIndex }),
    tryAgainOnServer: () => page.tryAgainOnServer(),
    transcribeOnPhone: () => page.transcribeOnPhone(),
  };
  const [actionFailed, setActionFailed] = useState<string | null>(null);
  // A slow action keeps its button busy until the call returns, so a second tap can't start it again.
  const runAction = async (id: string, action: NoticeAction) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusyId(id);
    try {
      await handlers[action.kind](action);
    } finally {
      busyRef.current = false;
      setBusyId(null);
    }
  };
  const run = async (notice: RecordingNotice) => {
    if (notice.action) await runAction(notice.id, notice.action);
  };
  // The server card says why its own call failed, so the person is never left looking at a button that did nothing.
  const runServerAction = async (action: NoticeAction) => {
    setActionFailed(null);
    try {
      await runAction(action.kind, action);
    } catch (error) {
      setActionFailed(error instanceof Error ? error.message : "That didn't start. Try again.");
    }
  };

  const [banner] = model.notices;
  const more = model.notices.length - 1;
  return (
    <>
      {model.statusLine ? (
        <StatusLine
          testID="status-line"
          text={model.statusLine.text}
          progress={model.statusLine.progress}
          tone={model.statusLine.tone}
          onPress={model.statusLine.steps ? () => setStepsOpen(true) : undefined}
        />
      ) : null}
      {banner ? (
        <Banner
          testID={banner.testID ?? 'notice-banner'}
          tone={banner.tone}
          text={banner.text}
          action={
            banner.action
              ? {
                  label: banner.action.label,
                  busy: busyId === banner.id,
                  onPress: () => void run(banner),
                }
              : undefined
          }
          more={more > 0 ? more : undefined}
          onMore={() => setNoticesOpen(true)}
        />
      ) : null}
      {model.serverFailure ? (
        <ServerFailedCard
          failure={model.serverFailure}
          busyKind={busyId}
          callFailed={actionFailed}
          onAction={(action) => void runServerAction(action)}
        />
      ) : null}
      {/* The sheets sit above the lines drawn after them; on the web harness a sheet paints in tree order. */}
      <View pointerEvents="box-none" style={styles.sheets}>
        <BottomSheet
          open={stepsOpen}
          onClose={() => setStepsOpen(false)}
          title="Processing"
          testID="steps-sheet"
        >
          <ProcessingSteps rec={page.rec} waitingForModel={page.waitingForModel} />
        </BottomSheet>
        <NoticeSheet
          open={noticesOpen}
          onClose={() => setNoticesOpen(false)}
          notices={model.notices}
          busyId={busyId}
          onAction={(notice) => void run(notice)}
        />
      </View>
      {copiedShown ? (
        <NoticeToast text="Summary copied" onDone={() => setCopiedShown(false)} />
      ) : null}
    </>
  );
}

// On the Transcript tab, above the lines: the phone's own speakers panel. Its notices are the banner's.
export function TranscriptNotices({ page }: { page: RecordingPage }) {
  // A recording transcribed again keeps the lines it has until the new ones are here.
  const phase = page.rows.length === 0 ? serverRunInput(page.rec)?.phase : undefined;
  if (phase === 'sending' || phase === 'working') {
    return (
      <TranscriptPlaceholders
        note={`${phase === 'working' ? 'You can close the app. ' : ''}The transcript shows here when your server is done.`}
      />
    );
  }
  return (
    // While the panel shows its lines it takes the room under the tabs, so its list can scroll.
    <View style={page.phonePanelShowing ? styles.fill : styles.none}>
      <PhoneSpeakersPanel
        rec={page.rec}
        playheadMs={page.playedMs}
        onSeek={page.seekToMs}
        onShowing={page.setPhonePanelShowing}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  none: { gap: space.s },
  fill: { flex: 1 },
  sheets: { ...StyleSheet.absoluteFill, zIndex: 1 },
});
