import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as Clipboard from 'expo-clipboard';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { File } from 'expo-file-system';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Alert, type FlatList, PanResponder, type PanResponderInstance, Share } from 'react-native';
import type { LanguageSpan } from '../../core/languages/spans';
import type { LocalRecording, Segment } from '../../core/recordings/types';
import type { SpeakerNameSuggestion } from '../../core/speakers/SpeakersApi';
import type { WebhooksSummary } from '../../core/webhooks/WebhooksApi';
import type { SpeechModelOption } from '../../core/transcription/TranscriptionApi';
import { onCodes } from '../../core/languages/list';
import { ApiFailure } from '../../core/upload/RecordingsApi';
import { useServices } from '../../services/ServicesProvider';
import { useToast } from '../../theme';
import { playerOptions } from './ScrubberTrack';
import { activeSegmentIndex, retryStage, seekFraction, transcriptText } from './segmentLogic';
import { type TranscriptRow, transcriptRows } from './cleanup/cleanSegments';
import type { TranscriptLine } from './cleanup/LineActions';
import { useCleanup, type CleanupState } from './cleanup/useCleanup';
import { isPhoneFallback } from './speakers/PhoneSpeakersNotice';
import { useSpeakers, type UseSpeakers } from './speakers/useSpeakers';
import { hasSummaryToRead } from './summary/SummaryTab';
import { useSummary, type SummaryView } from './summary/useSummary';
import { discardRecordingData } from './discardRecordingData';
import { readRecordingPreview, type RecordingPreview } from './recordingPreview';
import type { RecordingTab } from './RecordingTabs';
import { subscribeWhileShown } from '../subscribeWhileShown';
import { askServer, requeueOnPhone, serverRefusal } from './server/serverAgain';

export type RecordingSheetName =
  'menu' | 'details' | 'mode' | 'lineActions' | 'writeAs' | 'transcribeAgain';

// C6: everything the recording page computes, built once per render by RecordingScreen and handed to every region as
// its only data prop. A region reads what it needs from here; none needs RecordingScreen changed to get it.
export interface RecordingPage {
  // The route params and the clock.
  id: string;
  notice: string | undefined;
  // The first-frame preview the list row passed, or null (a deep link, or until the page uses it).
  preview: RecordingPreview | null;
  now: () => Date;
  focused: boolean;

  // The recording, its transcript lines and its audio.
  rec: LocalRecording;
  segments: Segment[];
  hasAudio: boolean;
  durationMs: number;
  // The phone's speech model isn't ready. False for a row the server transcribes: the phone needs no model for it (D14).
  waitingForModel: boolean;

  // Playback.
  isPlaying: boolean;
  playedMs: number;
  shownMs: number;
  fraction: number;
  // True while a finger is on the seek track.
  dragging: boolean;
  playingIndex: number;
  playingSpeakerLine: number;
  panHandlers: PanResponderInstance['panHandlers'];
  setTrackWidth: (width: number) => void;
  togglePlay: () => void;
  seekToMs: (ms: number) => void;
  playFrom: (atMs: number) => void;

  // Tabs.
  tab: RecordingTab;
  pickTab: (tab: RecordingTab) => void;

  // The results of the page's hooks, as they are.
  summary: SummaryView;
  summaryText: string | null;
  cleanup: CleanupState;
  speakerView: UseSpeakers;
  speakersState: UseSpeakers['state'];
  speakersRecording: UseSpeakers['view'];

  // The transcript list.
  rows: TranscriptRow[];
  list: RefObject<FlatList<TranscriptRow> | null>;
  phonePanelShowing: boolean;
  setPhonePanelShowing: (showing: boolean) => void;

  // Rename and delete.
  renaming: string | null;
  setRenaming: (title: string | null) => void;
  renameError: string | null;
  setRenameError: (message: string | null) => void;
  saveRename: () => Promise<void>;
  deleteError: string | null;

  // The status line's notices.
  phoneFallback: boolean;
  noticeUploading: boolean;
  retryProgress: number | null;
  retryError: string | null;
  canTryAgain: boolean;
  startRetry: () => Promise<void>;
  uploadAudioOnce: () => Promise<void>;
  retry: () => Promise<void>;
  // Asks the server to transcribe this recording again (P7 Try again).
  tryAgainOnServer: () => Promise<void>;
  // Moves a recording from the server to this phone, with the languages picked for it or else its own. Without the phone's
  // model it opens the download dialog and changes nothing.
  transcribeOnPhone: (spans?: LanguageSpan[] | null) => Promise<void>;
  // What the dialog runs once the model is here: the same move, with the languages picked before it opened.
  transcribeDownloaded: () => Promise<void>;
  // Transcribe again with Where = the server: asks it for `model` and waits for its lines. Rejects with the words to show.
  transcribeAgainOnServer: (model: SpeechModelOption) => Promise<void>;
  // The "download the model first" dialog (D14) is open.
  downloadFirst: boolean;
  setDownloadFirst: (open: boolean) => void;
  copied: boolean;

  // Speakers.
  namingId: string | null;
  setNamingId: (id: string | null) => void;
  naming: NonNullable<UseSpeakers['view']>['speakers']['rows'][number] | null;
  speakerNames: (prefix: string) => Promise<SpeakerNameSuggestion[]>;
  prepareRemotePlay: () => Promise<Record<string, string> | null>;
  saveSpeakerName: (name: string) => Promise<void>;

  // The menu's actions.
  webhookSummary: WebhooksSummary | null;
  webhookError: string | null;
  toggleMenu: () => void;
  startRename: () => void;
  copySummary: () => Promise<void>;
  shareSummary: () => void;
  shareTranscript: () => void;
  // Clears the lines and queues the recording again. `null` keeps the languages it was recorded with; otherwise
  // `spans` replace them. A recording on the server is marked to send the new transcript.
  transcribeAgain: (spans: LanguageSpan[] | null) => Promise<void>;
  confirmDelete: () => void;
  changeSendToWebhooks: (send: boolean) => Promise<void>;

  // The sheets: at most one is open.
  sheet: RecordingSheetName | null;
  openSheet: (name: RecordingSheetName) => void;
  closeSheet: () => void;
  actionLine: TranscriptLine | null;
  openLineActions: (line: TranscriptLine) => void;
  writeAsLine: TranscriptLine | null;
  openWriteAs: (line: TranscriptLine) => void;
}

// 'loading' until the first lookup returns; 'missing' when the row is gone or deleted.
export type RecordingPageState =
  | { kind: 'loading'; preview: RecordingPreview | null }
  | { kind: 'missing' }
  | { kind: 'ready'; page: RecordingPage };

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function useRecordingPage(now: () => Date): RecordingPageState {
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string; notice?: string }>();
  const { id, notice } = params;
  const preview = readRecordingPreview(params);
  const toast = useToast();
  const {
    repo,
    pipeline,
    models,
    webhooks,
    speakers,
    speakerWindows,
    headStarts,
    uploadSettings,
    speakerRetry,
    authHeaders,
    transcriptionApi,
  } = useServices();
  const [rec, setRec] = useState<LocalRecording | undefined>();
  const [retryProgress, setRetryProgress] = useState<number | null>(null);
  const [retryError, setRetryError] = useState<string | null>(null);
  // The first lookup has not returned yet: until it has, the row is not "missing", it is loading.
  const [loaded, setLoaded] = useState(false);
  const [, rerender] = useState(0);
  useEffect(() => models.subscribe(() => rerender((n) => n + 1)), [models]);
  useEffect(() => uploadSettings.subscribe(() => rerender((n) => n + 1)), [uploadSettings]);
  const [downloadFirst, setDownloadFirst] = useState(false);
  // What was asked for when the dialog opened: the languages, and the stage the recording was in.
  const askedForPhone = useRef<{
    spans: LanguageSpan[] | null;
    stage: LocalRecording['stage'];
  } | null>(null);
  // One request per tap: set before the first await, so a second tap in the same tick sends nothing.
  const askingServer = useRef(false);
  const waitingForModel =
    !rec?.transcribeOn && models.state(models.selectedId()).status !== 'ready';
  const [dragFraction, setDragFraction] = useState<number | null>(null);
  const trackWidth = useRef(0);
  const dragStart = useRef(0);
  const seekTo = useRef<(fraction: number) => void>(() => undefined);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [sheet, setSheet] = useState<RecordingSheetName | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [webhookSummary, setWebhookSummary] = useState<WebhooksSummary | null>(null);
  const [webhookError, setWebhookError] = useState<string | null>(null);
  const webhookBusy = useRef(false);
  const player = useAudioPlayer(rec?.audioUri ?? null, playerOptions);
  const status = useAudioPlayerStatus(player);
  const focused = useIsFocused();
  const summary = useSummary(rec?.serverId, focused);
  // Null until the person picks a tab: then the screen opens on the summary when there is one.
  const [pickedTab, setPickedTab] = useState<RecordingTab | null>(null);
  const [copied, setCopied] = useState(false);
  const cleanup = useCleanup(rec?.serverId, focused);
  // The transcript line a long press chose, and the line its Write as sheet is for.
  const [actionLine, setActionLine] = useState<TranscriptLine | null>(null);
  const [writeAsLine, setWriteAsLine] = useState<TranscriptLine | null>(null);
  const [scrollTo, setScrollTo] = useState<number | null>(null);
  const list = useRef<FlatList<TranscriptRow>>(null);
  const rows = useMemo(
    () => transcriptRows(segments, cleanup.view, cleanup.version),
    [segments, cleanup.view, cleanup.version],
  );
  const tab = pickedTab ?? (hasSummaryToRead(summary.card) ? 'summary' : 'transcript');

  useEffect(() => {
    setPickedTab(null);
  }, [id]);

  // A time tapped on the summary switches to the transcript; the list exists only then, so scroll after it mounts.
  useEffect(() => {
    if (tab !== 'transcript' || scrollTo === null) return;
    // Clean lines keep their raw segment's index, so find the row that stands for it.
    const at = rows.findIndex((r) => r.index === scrollTo);
    if (at >= 0) list.current?.scrollToIndex({ index: at, animated: false });
    setScrollTo(null);
  }, [tab, scrollTo, rows]);
  const speakerView = useSpeakers(rec?.serverId, rec?.audioUploaded);
  const [namingId, setNamingId] = useState<string | null>(null);
  // The phone's own speakers panel is showing the lines, so the plain list stays out (they would show twice).
  const [phonePanelShowing, setPhonePanelShowing] = useState(false);

  useEffect(() => {
    let live = true;
    // A new id starts unloaded, so the last recording's state never shows as this one's "not found".
    setLoaded(false);
    const load = () =>
      void Promise.all([repo.get(id), repo.segments(id)]).then(([row, segs]) => {
        if (!live) return;
        setRec(row);
        setSegments(segs);
        setLoaded(true);
      });
    load();
    const off = subscribeWhileShown(repo.subscribe, load);
    return () => {
      live = false;
      off();
    };
  }, [repo, id]);

  // The counts under the switch are read when the menu opens; when they can't be read the line is generic.
  const menuOpen = sheet === 'menu';
  useEffect(() => {
    if (!menuOpen) return;
    let live = true;
    webhooks.summary().then(
      (summary) => live && setWebhookSummary(summary),
      () => live && setWebhookSummary(null),
    );
    return () => {
      live = false;
    };
  }, [menuOpen, webhooks]);

  const durationMs = rec?.durationMs ?? 0;
  seekTo.current = (fraction) => void player.seekTo((fraction * durationMs) / 1000);
  // Tap or drag on the track seeks. The thumb and the fill ignore touches, so locationX is the track's.
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (e) => {
          dragStart.current = e.nativeEvent.locationX;
          setDragFraction(seekFraction(dragStart.current, trackWidth.current));
        },
        onPanResponderMove: (_e, g) =>
          setDragFraction(seekFraction(dragStart.current + g.dx, trackWidth.current)),
        onPanResponderRelease: (_e, g) => {
          seekTo.current(seekFraction(dragStart.current + g.dx, trackWidth.current));
          setDragFraction(null);
        },
        onPanResponderTerminate: () => setDragFraction(null),
      }),
    [],
  );

  if (!loaded) return { kind: 'loading', preview };
  if (!rec || rec.deletedAt) return { kind: 'missing' };

  const hasAudio = rec.audioUri !== null;
  const playedMs = (status.currentTime ?? 0) * 1000;
  const playingIndex = activeSegmentIndex(segments, playedMs);
  const fraction = dragFraction ?? (durationMs > 0 ? Math.min(1, playedMs / durationMs) : 0);
  const shownMs = dragFraction === null ? playedMs : dragFraction * durationMs;

  const closeSheet = () => {
    setSheet(null);
    setWebhookError(null);
  };
  const closeMenu = () => {
    setSheet((open) => (open === 'menu' ? null : open));
    setWebhookError(null);
  };

  const speakersState = speakerView.state;
  const speakersRecording = speakerView.view;
  const playingSpeakerLine = speakersRecording
    ? activeSegmentIndex(speakersRecording.segments, playedMs)
    : -1;
  const naming = speakersRecording?.speakers.rows.find((r) => r.id === namingId) ?? null;

  // P5 also shows for a phone fallback before the server has a view: with Upload audio on the audio is on its way.
  // A state this build doesn't know offers no phone-fallback actions either.
  const phoneFallback =
    isPhoneFallback(rec.speakers) && speakersState !== 'done' && speakersState !== 'unknown';
  const noticeUploading =
    rec.uploadAudioOnce === true && !rec.audioUploaded && !rec.error
      ? true
      : phoneFallback && uploadSettings.get().uploadAudio && !rec.audioUploaded;

  const startRetry = async () => {
    setRetryError(null);
    setRetryProgress(0);
    try {
      await speakerRetry.retry(rec.id, setRetryProgress);
    } catch (error) {
      setRetryError(message(error));
    } finally {
      setRetryProgress(null);
    }
  };
  const canTryAgain = retryProgress !== null || speakerRetry.canRetry(rec);

  const uploadAudioOnce = async () => {
    await repo.update(rec.id, { uploadAudioOnce: true });
    pipeline.kick();
  };

  const saveRename = async () => {
    try {
      await repo.rename(rec.id, renaming ?? '');
      setRenaming(null);
      setRenameError(null);
    } catch (error) {
      setRenameError(message(error));
    }
  };

  const transcribeAgain = async (spans: LanguageSpan[] | null) => {
    closeSheet();
    if (rec.transcribeOn) {
      await transcribeOnPhone(spans);
      return;
    }
    await repo.clearSegments(rec.id);
    // One update, so the pipeline never picks up a queued row that still has the old languages.
    await repo.update(rec.id, {
      stage: 'queued',
      progress: 0,
      error: undefined,
      // The new transcription is its own record: its model, time and pauses start from nothing.
      transcription: undefined,
      ...(spans ? { languages: spans } : {}),
      ...(rec.serverId ? { transcriptPending: true } : {}),
    });
    pipeline.kick();
  };

  const retry = async () => {
    await repo.update(rec.id, {
      stage: retryStage(rec.error?.stage, rec),
      progress: 0,
      error: undefined,
    });
    pipeline.kick();
  };

  const withServerGuard = async (work: () => Promise<void>) => {
    if (askingServer.current) return;
    askingServer.current = true;
    try {
      await work();
    } finally {
      askingServer.current = false;
    }
  };

  // Rejects with the words to show: the card or the sheet that asked is still open.
  const askOnServer = (model?: SpeechModelOption) =>
    withServerGuard(async () => {
      try {
        await askServer({ repo, api: transcriptionApi, kick: () => pipeline.kick() }, rec, model);
      } catch (error) {
        throw new Error(error instanceof ApiFailure ? serverRefusal(error) : message(error), {
          cause: error,
        });
      }
    });

  const tryAgainOnServer = () => askOnServer();

  const transcribeAgainOnServer = async (model: SpeechModelOption) => {
    await askOnServer(model);
    closeSheet();
  };

  // The phone's model is downloaded only now (D14): with none, the dialog asks first.
  const transcribeOnPhone = async (spans: LanguageSpan[] | null = null) => {
    // Read again: a download can take minutes, and the recording may be deleted or lose its audio meanwhile.
    const current = await repo.get(rec.id);
    if (!current || current.deletedAt) return;
    if (!current.audioUri) {
      toast.show(
        'This phone no longer has the audio, so it can only be transcribed on your server.',
      );
      return;
    }
    if (models.state(models.selectedId()).status !== 'ready') {
      askedForPhone.current = { spans, stage: current.stage };
      setDownloadFirst(true);
      return;
    }
    await requeueOnPhone(repo, current, onCodes(models.languages()), spans);
    pipeline.kick();
  };

  // The download goes on when the person leaves the page, and so does what they asked for. If the recording went another
  // way meanwhile, such as to the server, that newer choice stands.
  const transcribeDownloaded = async () => {
    const asked = askedForPhone.current;
    const current = await repo.get(rec.id);
    if (!asked || current?.stage !== asked.stage) return;
    await transcribeOnPhone(asked.spans);
  };

  const remove = async () => {
    try {
      await repo.softDelete(rec.id);
    } catch (error) {
      setDeleteError(message(error));
      return;
    }
    await discardRecordingData(
      {
        deleteFile(uri) {
          const file = new File(uri);
          if (file.exists) file.delete();
        },
        speakerWindows,
        headStarts,
      },
      rec,
    );
    router.back();
  };

  const confirmDelete = () => {
    closeMenu();
    setDeleteError(null);
    Alert.alert(
      'Delete this recording?',
      'It is removed from this phone. Any copy on your server stays until you delete it on the web.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => void remove() },
      ],
    );
  };

  const shareTranscript = () => {
    closeMenu();
    void Share.share({ message: transcriptText(rec.title, segments) });
  };

  // Only a finished summary has text to copy; a state this build doesn't know offers nothing.
  const summaryText = summary.card?.state === 'ready' ? (summary.card.copyText ?? null) : null;

  const copySummary = async () => {
    closeMenu();
    if (summaryText === null) return;
    await Clipboard.setStringAsync(summaryText);
    toast.show('Summary copied');
  };

  const shareSummary = () => {
    closeMenu();
    if (summaryText !== null) void Share.share({ message: summaryText });
  };

  const playFrom = (atMs: number) => {
    void player.seekTo(atMs / 1000);
    player.play();
    const at = segments.findLastIndex((s) => s.startMs <= atMs);
    if (at >= 0) setScrollTo(at);
    setPickedTab('transcript');
  };

  // Before the upload the choice is only stored (the upload carries it). After it, the server hears first.
  const changeSendToWebhooks = async (send: boolean) => {
    if (webhookBusy.current) return;
    webhookBusy.current = true;
    setWebhookError(null);
    try {
      if (rec.serverId) {
        try {
          await webhooks.setSendToWebhooks(rec.serverId, send);
        } catch {
          setWebhookError("Couldn't reach the server. Try again when you're online.");
          return;
        }
      }
      try {
        await repo.update(rec.id, { sendToWebhooks: send });
      } catch {
        setWebhookError("Couldn't save the change on this phone. Try again.");
      }
    } finally {
      webhookBusy.current = false;
    }
  };

  const page: RecordingPage = {
    id,
    notice,
    preview,
    now,
    focused,
    rec,
    segments,
    hasAudio,
    durationMs,
    waitingForModel,
    isPlaying: status.playing,
    playedMs,
    shownMs,
    fraction,
    dragging: dragFraction !== null,
    playingIndex,
    playingSpeakerLine,
    panHandlers: pan.panHandlers,
    setTrackWidth: (width) => {
      trackWidth.current = width;
    },
    togglePlay: () => (status.playing ? player.pause() : player.play()),
    seekToMs: (ms) => void player.seekTo(ms / 1000),
    playFrom,
    tab,
    pickTab: setPickedTab,
    summary,
    summaryText,
    cleanup,
    speakerView,
    speakersState,
    speakersRecording,
    rows,
    list,
    phonePanelShowing,
    setPhonePanelShowing,
    renaming,
    setRenaming,
    renameError,
    setRenameError,
    saveRename,
    deleteError,
    phoneFallback,
    noticeUploading,
    retryProgress,
    retryError,
    canTryAgain,
    startRetry,
    uploadAudioOnce,
    retry,
    tryAgainOnServer,
    transcribeOnPhone,
    transcribeDownloaded,
    transcribeAgainOnServer,
    downloadFirst,
    setDownloadFirst,
    copied,
    namingId,
    setNamingId,
    naming,
    speakerNames: (prefix) => speakers.names(prefix),
    prepareRemotePlay: async () => {
      try {
        return await authHeaders.headers();
      } catch (error) {
        if (error instanceof ApiFailure && error.kind === 'unauthorized') return null;
        throw error;
      }
    },
    saveSpeakerName: async (name) => {
      if (!naming) return;
      await speakerView.rename(naming.id, name);
      setNamingId(null);
    },
    webhookSummary,
    webhookError,
    toggleMenu: () => {
      setCopied(false);
      if (menuOpen) closeMenu();
      else setSheet('menu');
    },
    startRename: () => {
      closeMenu();
      setRenaming(rec.title);
    },
    copySummary,
    shareSummary,
    shareTranscript,
    transcribeAgain,
    confirmDelete,
    changeSendToWebhooks,
    sheet,
    openSheet: setSheet,
    closeSheet,
    actionLine,
    openLineActions: (line) => {
      setActionLine(line);
      setSheet('lineActions');
    },
    writeAsLine,
    openWriteAs: (line) => {
      setActionLine(null);
      setWriteAsLine(line);
      setSheet('writeAs');
    },
  };
  return { kind: 'ready', page };
}
