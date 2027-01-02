import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ChevronIcon, PersonIcon, SearchIcon } from '../components/icons';
import { ApiError } from '../api/client';
import { recordingApi } from '../api/recording';
import type { RecordingPage as RecordingView } from '../api/recordingsTypes';
import type { SummaryCard as SummaryCardView } from '../api/summaryTypes';
import { track } from '../findings/track';
import { useLiveEvent, useReReadOnLive } from '../realtime/hooks';
import { useMe } from '../SignInGate';
import { CorrectedToast } from './recording/correct/CorrectedToast';
import { CorrectingProvider } from './recording/correct/CorrectingContext';
import { currentSegment } from './recording/currentSegment';
import { NoAccess, AccessLost } from './recording/NoAccess';
import { ViewerBanner } from './recording/ViewerBanner';
import { ShareButton } from './recording/ShareButton';
import { DeleteDialog } from './recording/DeleteDialog';
import { DetailsPanel } from './recording/DetailsPanel';
import { DownloadCard, DownloadMenu } from './recording/DownloadMenu';
import { ChangesView } from './recording/cleanup/ChangesView';
import { CleanupBanner } from './recording/cleanup/CleanupBanner';
import { CleanupPill } from './recording/cleanup/CleanupPill';
import { CleanupTranscript } from './recording/cleanup/CleanupTranscript';
import { findInViews } from './recording/cleanup/findInViews';
import { ModeMenu } from './recording/cleanup/ModeMenu';
import { CorrectWaitNote } from './recording/correct/CorrectWaitNote';
import { SelectionToolbar } from './recording/cleanup/SelectionToolbar';
import { useCleanupView } from './recording/cleanup/useCleanupView';
import { ViewSwitch } from './recording/cleanup/ViewSwitch';
import { formatClock } from './recording/formatClock';
import { linkedMoment } from './recording/linkedMoment';
import { Player } from './recording/Player';
import { LockScreenTag } from '../components/LockScreenTag';
import { RecordingSourceIcon } from './recordings/RecordingSourceIcon';
import { RecordingTitle } from './recording/RecordingTitle';
import { RecordingTags } from './recording/tags/RecordingTags';
import { SummaryCard } from './recording/summary/SummaryCard';
import { useSummaryPoll } from './recording/summary/useSummaryPoll';
import { LineSelectionProvider } from './recording/speakers/LineSelectionProvider';
import { SelectionBar } from './recording/speakers/SelectionBar';
import { SpeakerShell } from './recording/speakers/SpeakerShell';
import { SpeakersCard } from './recording/speakers/SpeakersCard';
import { SpeakerTimeline } from './recording/speakers/SpeakerTimeline';
import { LanguagesMenu } from './recording/languages/LanguagesMenu';
import { ServerTranscriptionStatus } from './recording/ServerTranscriptionStatus';
import { ServerWhereLabel } from './recording/ServerWhereLabel';
import { TranscriptView } from './recording/TranscriptView';
import { WebhooksBox } from './recording/WebhooksBox';

// While speakers are being found, the page reads the recording again this often, on top of the live event.
const speakersReloadMs = 3000;

type Load =
  | { state: 'loading' }
  | { state: 'missing' }
  | { state: 'failed'; message: string }
  | { state: 'ready'; recording: RecordingView; lost: boolean };

export function RecordingPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [reRead, setReRead] = useState(0);
  const reReadNow = () => setReRead((n) => n + 1);

  // A change to this recording made anywhere (its audio arriving, a rename) re-reads it; deleted elsewhere goes back to
  // the list. A connection that comes back re-reads too, as it may have missed events.
  useLiveEvent((e) => {
    if (e.type === 'recordingChanged' && e.recordingId === id) reReadNow();
    if (e.type === 'recordingDeleted' && e.recordingId === id) navigate('/', { replace: true });
  });
  useReReadOnLive(reReadNow);

  // A re-read keeps the page mounted, so a title being typed in RenameTitle stays. Latest wins: each request, and a
  // rename's answer, takes the next sequence number, and an answer that is no longer the newest is dropped.
  const sequence = useRef(0);
  useEffect(() => {
    const mine = ++sequence.current;
    recordingApi
      .get(id)
      .then(
        (recording) =>
          mine === sequence.current && setLoad({ state: 'ready', recording, lost: false }),
      )
      .catch((e: unknown) => {
        if (mine !== sequence.current) return;
        if (e instanceof ApiError && e.status === 404) {
          // The first load is W13; a later request that answers 404 means access went while the page was open (S20).
          setLoad((shown) =>
            shown.state === 'ready' && shown.recording.id === id
              ? { ...shown, lost: true }
              : { state: 'missing' },
          );
          return;
        }
        const message = e instanceof Error ? e.message : 'Request failed';
        // Once this recording is shown, a failed background re-read keeps it (and the player and a title being typed);
        // the next change or reconnect reads again.
        setLoad((shown) =>
          shown.state === 'ready' && shown.recording.id === id
            ? shown
            : { state: 'failed', message },
        );
      });
  }, [id, reRead]);

  const findingSpeakers =
    load.state === 'ready' &&
    (load.recording.speakers.state === 'queued' || load.recording.speakers.state === 'running');
  // A read that fails is kept off the screen above, so the next tick simply tries again.
  useEffect(() => {
    if (!findingSpeakers) return;
    const timer = setInterval(() => setReRead((n) => n + 1), speakersReloadMs);
    return () => clearInterval(timer);
  }, [findingSpeakers]);

  // Stable, so the correcting context (which hands it out as replacePage) isn't rebuilt on every render.
  const onChanged = useCallback((recording: RecordingView) => {
    sequence.current += 1;
    setLoad({ state: 'ready', recording, lost: false });
  }, []);

  if (load.state === 'loading') return <p className="text-meta text-ink-muted">Loading…</p>;
  if (load.state === 'missing') return <NoAccess />;
  if (load.state === 'failed') {
    return (
      <p role="alert" className="text-danger">
        {load.message}
      </p>
    );
  }
  return (
    <RecordingBody
      recording={load.recording}
      lost={load.lost}
      onProbe={reReadNow}
      onLost={() =>
        setLoad((shown) => (shown.state === 'ready' ? { ...shown, lost: true } : shown))
      }
      onChanged={onChanged}
    />
  );
}

function RecordingBody({
  recording,
  lost,
  onProbe,
  onLost,
  onChanged,
}: {
  recording: RecordingView;
  lost: boolean;
  // Something the page can't read the answer of (audio, a download) failed: read the page again to see if access went.
  onProbe: () => void;
  onLost: () => void;
  onChanged: (recording: RecordingView) => void;
}) {
  const navigate = useNavigate();
  const audio = useRef<HTMLAudioElement>(null);
  const me = useMe();
  const isAdmin = me?.isAdmin === true;
  const transcriptBody = useRef<HTMLDivElement>(null);
  const { view, setView } = useCleanupView(recording.cleanup);
  // An agent's link (?t=<seconds>) opens the page at that moment, paused, with its line highlighted (W10).
  const [searchParams] = useSearchParams();
  const linkedSecond = linkedMoment(searchParams.get('t'), recording.durationMs);
  const [playing, setPlaying] = useState(() =>
    linkedSecond === null ? -1 : currentSegment(recording.segments, linkedSecond * 1000),
  );
  const [linkNote, setLinkNote] = useState(linkedSecond !== null);
  // A new ?t= on the mounted page is a new link: its note and line show again, and it is applied to the player again.
  const [shownLink, setShownLink] = useState(linkedSecond);
  if (shownLink !== linkedSecond) {
    setShownLink(linkedSecond);
    setLinkNote(linkedSecond !== null);
    if (linkedSecond !== null) {
      setPlaying(currentSegment(recording.segments, linkedSecond * 1000));
    }
  }
  // The link is applied to the player once its metadata is in; the seek that does it doesn't count as the person's.
  // It holds the second last applied, so a changed link applies again.
  const linkApplied = useRef<number | null>(null);
  const ownSeek = useRef(false);
  const [query, setQuery] = useState('');
  const [activeMatch, setActiveMatch] = useState(0);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // The live card: the card, the side panel and the download menu all read this one.
  // A viewer sees the summary read-only (only once it is ready or running) and never polls the owner-only summary API,
  // so a running summary shows its progress as of the page load.
  const [summary, setSummary] = useState<SummaryCardView>(recording.summary);
  // Where the suggested-title strip renders: under the meta line, the full width of the page.
  const [stripSlot, setStripSlot] = useState<HTMLElement | null>(null);
  useSummaryPoll(
    recording.id,
    recording.access === 'viewer' ? { ...summary, pollAfterMs: null } : summary,
    setSummary,
  );
  // A live re-read of the recording brings a fresher card than the one this body started from.
  const [readCard, setReadCard] = useState(recording.summary);
  if (readCard !== recording.summary) {
    setReadCard(recording.summary);
    setSummary(recording.summary);
  }
  const [removeError, setRemoveError] = useState<string | null>(null);

  // Once for each recording shown, not for the page reading it again.
  useEffect(() => {
    track('recording.opened', { access: recording.access });
  }, [recording.id, recording.access]);

  const viewer = recording.access === 'viewer';
  const ownSummary = viewer ? null : summary;
  // A viewer's card: only a ready summary or one in progress (never none, failed, notSetUp or tooShort).
  const viewerCardStates: string[] = ['ready', 'queued', 'detecting', 'summarising', 'combining'];
  const shownSummary = viewer
    ? viewerCardStates.includes(summary.state)
      ? summary
      : null
    : summary;

  // An <audio> element doesn't say why it failed, so each error reads the page again: a 404 shows S20, anything else
  // leaves the page as it is.
  useEffect(() => {
    const element = audio.current;
    if (!element) return;
    element.addEventListener('error', onProbe);
    return () => element.removeEventListener('error', onProbe);
  }, [onProbe, recording.audioUrl, lost]);

  useEffect(() => {
    const element = audio.current;
    if (!element || linkedSecond === null) return;
    function apply() {
      if (!element || linkApplied.current === linkedSecond) return;
      linkApplied.current = linkedSecond;
      ownSeek.current = element.currentTime !== linkedSecond;
      element.currentTime = linkedSecond!;
    }
    // Playing, or seeking anywhere else, ends the note.
    const dismiss = () => setLinkNote(false);
    const onSeeking = () => {
      if (ownSeek.current) ownSeek.current = false;
      else dismiss();
    };
    if (element.readyState >= 1) apply();
    element.addEventListener('loadedmetadata', apply);
    element.addEventListener('play', dismiss);
    element.addEventListener('seeking', onSeeking);
    return () => {
      element.removeEventListener('loadedmetadata', apply);
      element.removeEventListener('play', dismiss);
      element.removeEventListener('seeking', onSeeking);
    };
  }, [linkedSecond, recording.audioUrl, lost]);

  const matches = useMemo(
    () =>
      findInViews(
        view,
        recording.segments.map((s) => s.text),
        (recording.cleanup.segments ?? []).map((s) => s.text),
        query,
      ),
    [view, recording.segments, recording.cleanup.segments, query],
  );

  function seek(startMs: number) {
    const element = audio.current;
    if (!element) return;
    element.currentTime = startMs / 1000;
    setPlaying(currentSegment(recording.segments, startMs));
    setLinkNote(false);
    // A play() the browser refuses (autoplay policy) leaves the seek in place.
    element.play().catch(() => undefined);
  }

  function step(delta: number) {
    if (matches.length > 0) setActiveMatch((activeMatch + delta + matches.length) % matches.length);
  }

  async function remove() {
    try {
      await recordingApi.remove(recording.id);
      navigate('/');
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : 'Delete failed');
    }
  }

  async function hide() {
    try {
      await recordingApi.hide(recording.id);
      navigate('/?owner=others');
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) onLost();
      else setRemoveError(e instanceof Error ? e.message : 'Remove failed');
    }
  }

  // While the server has not produced the lines, its status stands where the transcript would be (W10 to W12).
  const serverStatusShown = ['waiting_audio', 'queued', 'running', 'failed'].includes(
    recording.transcription.state,
  );

  // The hint says so only where selecting a word offers Correct (S5 goes back to today's words).
  const correctHint =
    recording.canCorrect && recording.correctWaitLabel === null && view !== 'changes'
      ? ' · select a word to correct it'
      : '';

  return (
    <CorrectingProvider
      canCorrect={recording.canCorrect}
      waitLabel={recording.correctWaitLabel}
      view={view}
      replacePage={onChanged}
    >
      <SpeakerShell recording={recording} audioRef={audio} onSeek={seek} onChanged={onChanged}>
        <div className="grid gap-4">
          <nav className="flex items-center gap-1 text-sm text-ink-muted">
            <Link to={viewer ? '/?owner=others' : '/'} className="font-bold text-signal-text">
              {viewer ? 'Shared with me' : 'Recordings'}
            </Link>
            <ChevronIcon size={14} />
            <span>{recording.title}</span>
          </nav>
          {viewer && (
            <ViewerBanner ownerName={recording.ownerName} sharedLabel={recording.sharedLabel} />
          )}
          <div className="flex items-start justify-between gap-4">
            <RecordingTitle
              title={recording.title}
              summary={summary}
              viewer={viewer}
              onSave={async (title) => onChanged(await recordingApi.rename(recording.id, title))}
              onCard={setSummary}
              stripSlot={stripSlot}
            />
            <div className="flex items-center gap-2">
              {!viewer && <ShareButton recordingId={recording.id} title={recording.title} />}
              <DownloadMenu
                id={recording.id}
                cleanup={recording.cleanup}
                hasAudio={recording.audioUrl !== null}
                canDownloadAudio={recording.canDownloadAudio}
                withSpeakerNames={recording.speakers.state === 'done'}
                onDownload={onProbe}
                summary={ownSummary}
              />
            </div>
          </div>
          <p className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-ink-muted">
            {viewer && <span>{recording.ownerName}</span>}
            <span className="inline-flex items-center gap-1.5">
              <RecordingSourceIcon kind={recording.sourceKind} size={16} />
              {recording.sourceLabel}
              {recording.startedFromLockScreen && <LockScreenTag />}
            </span>
            <span>{recording.recordedLabel}</span>
            <span className="font-mono">{recording.lengthLabel}</span>
            <span className="font-mono">{recording.words.toLocaleString('en-US')} words</span>
            <ServerWhereLabel transcription={recording.transcription} />
            {recording.languages ? (
              <LanguagesMenu
                languages={recording.languages}
                durationMs={recording.durationMs}
                lengthLabel={recording.lengthLabel}
              />
            ) : (
              <span>{recording.language}</span>
            )}
            {recording.speakers.state === 'done' && recording.speakers.rows.length > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <PersonIcon size={16} />
                {recording.speakers.rows.length}{' '}
                {recording.speakers.rows.length === 1 ? 'speaker' : 'speakers'}
              </span>
            )}
            <CleanupPill cleanup={recording.cleanup} />
            {!viewer && recording.sharingLabel && <span>{recording.sharingLabel}</span>}
          </p>
          {!viewer && (
            <RecordingTags recordingId={recording.id} summary={summary} onCard={setSummary} />
          )}
          <div ref={setStripSlot} data-testid="title-strip-slot" className="empty:hidden" />
          {confirmingDelete && (
            <DeleteDialog
              title={recording.title}
              error={deleteError}
              onConfirm={() => void remove()}
              onCancel={() => {
                setConfirmingDelete(false);
                setDeleteError(null);
              }}
            />
          )}

          {lost ? (
            <AccessLost />
          ) : (
            <>
              <div className="panel p-3">
                {recording.audioUrl === null ? (
                  <p className="text-ink-muted">Audio kept on the phone</p>
                ) : (
                  <Player
                    audioRef={audio}
                    src={recording.audioUrl}
                    onTime={(seconds) =>
                      setPlaying(currentSegment(recording.segments, seconds * 1000))
                    }
                  />
                )}
                <SpeakerTimeline />
              </div>

              <div className="grid items-start gap-4 lg:grid-cols-[1fr_300px]">
                <div className="grid gap-4">
                  {shownSummary && (
                    <SummaryCard
                      recordingId={recording.id}
                      card={shownSummary}
                      onCard={setSummary}
                      onSeek={seek}
                      readOnly={viewer}
                    />
                  )}
                  <CleanupBanner
                    cleanup={recording.cleanup}
                    recordingId={recording.id}
                    isAdmin={isAdmin}
                    viewer={viewer}
                    onStarted={(cleanup) => onChanged({ ...recording, cleanup })}
                    modeMenu={
                      <ModeMenu
                        cleanup={recording.cleanup}
                        recordingId={recording.id}
                        variant="banner"
                        canRun={!viewer}
                      />
                    }
                    onShowChanges={() => setView('changes')}
                  />
                  {serverStatusShown ? (
                    // Keyed, so a retry that is still out when the page moves to another recording can't answer there.
                    <ServerTranscriptionStatus
                      key={recording.id}
                      recordingId={recording.id}
                      transcription={recording.transcription}
                      onChanged={onProbe}
                    />
                  ) : (
                    <LineSelectionProvider>
                      <section aria-label="Transcript" className="panel">
                        <div className="flex items-center justify-between gap-3 border-b border-edge p-3">
                          <div className="flex items-center">
                            {/* No Clean or Changes tab while no model is set up (S12). */}
                            {recording.cleanup.state !== 'notSetUp' && (
                              <ViewSwitch
                                view={view}
                                onChange={setView}
                                cleanup={recording.cleanup}
                              />
                            )}
                            <ModeMenu
                              cleanup={recording.cleanup}
                              recordingId={recording.id}
                              variant="header"
                              canRun={!viewer}
                            />
                            <span className="text-meta text-ink-muted">
                              {linkNote && linkedSecond !== null && recording.audioUrl !== null
                                ? `Opened at ${formatClock(linkedSecond)} from a link. Press play to listen from here.`
                                : !viewer &&
                                    recording.speakers.state === 'done' &&
                                    recording.speakers.rows.length > 0
                                  ? `Click a line to play from there · click a name to rename${correctHint}`
                                  : `Click a line to play from there${correctHint}`}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="relative">
                              <SearchIcon
                                size={14}
                                aria-hidden="true"
                                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted"
                              />
                              <input
                                type="search"
                                aria-label="Find in transcript"
                                placeholder="Find in transcript"
                                value={query}
                                onChange={(e) => {
                                  setQuery(e.target.value);
                                  setActiveMatch(0);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') step(e.shiftKey ? -1 : 1);
                                }}
                                className="rounded-lg border border-edge-strong bg-panel py-1.5 pl-8 pr-3 text-sm text-ink"
                              />
                            </span>
                            {query.trim() !== '' && (
                              <>
                                <span aria-live="polite" className="text-meta text-ink-muted">
                                  {matches.length === 0
                                    ? 'No matches'
                                    : `${activeMatch + 1} of ${matches.length}`}
                                </span>
                                <button
                                  type="button"
                                  aria-label="Previous match"
                                  onClick={() => step(-1)}
                                  className="px-1 text-ink"
                                >
                                  ↑
                                </button>
                                <button
                                  type="button"
                                  aria-label="Next match"
                                  onClick={() => step(1)}
                                  className="px-1 text-ink"
                                >
                                  ↓
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                        <SelectionBar />
                        <CorrectWaitNote />
                        <div ref={transcriptBody}>
                          {view === 'clean' && (
                            <CleanupTranscript
                              cleanup={recording.cleanup}
                              recordingSegments={recording.segments}
                              speakers={recording.speakers.rows}
                              view={view}
                              playing={playing}
                              matches={matches}
                              activeMatch={activeMatch}
                              onSeek={seek}
                            />
                          )}
                          {view === 'changes' && (
                            <ChangesView
                              recordingId={recording.id}
                              changesLabel={recording.cleanup.card?.changesLabel ?? null}
                              onSeek={seek}
                            />
                          )}
                          {view === 'raw' && (
                            <TranscriptView
                              segments={recording.segments}
                              playing={playing}
                              matches={matches}
                              activeMatch={activeMatch}
                              linkedLine={
                                linkedSecond === null
                                  ? undefined
                                  : currentSegment(recording.segments, linkedSecond * 1000)
                              }
                              onSeek={seek}
                            />
                          )}
                        </div>
                        {!viewer && (
                          <SelectionToolbar
                            recordingId={recording.id}
                            isAdmin={isAdmin}
                            containerRef={transcriptBody}
                          />
                        )}
                      </section>
                    </LineSelectionProvider>
                  )}
                </div>
                <div className="grid gap-4">
                  <SpeakersCard />
                  <DetailsPanel recording={recording} summary={ownSummary} />
                  {recording.webhooks && (
                    <WebhooksBox
                      recordingId={recording.id}
                      webhooks={recording.webhooks}
                      onChange={(webhooks) => onChanged({ ...recording, webhooks })}
                    />
                  )}
                  <DownloadCard
                    id={recording.id}
                    cleanup={recording.cleanup}
                    hasAudio={recording.audioUrl !== null}
                    canDownloadAudio={recording.canDownloadAudio}
                    withSpeakerNames={recording.speakers.state === 'done'}
                    onDownload={onProbe}
                    summary={ownSummary}
                  />
                  {viewer ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void hide()}
                        className="justify-self-start rounded-lg border border-edge-strong bg-panel px-3 py-2 text-sm font-semibold text-ink-muted"
                      >
                        Remove from my list
                      </button>
                      {removeError && (
                        <p role="alert" className="text-meta text-danger">
                          {removeError}
                        </p>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmingDelete(true)}
                      className="rounded-lg border border-danger bg-panel px-3 py-2 text-sm font-bold text-danger"
                    >
                      Delete recording
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
          <CorrectedToast recordingId={recording.id} isAdmin={isAdmin} />
        </div>
      </SpeakerShell>
    </CorrectingProvider>
  );
}
