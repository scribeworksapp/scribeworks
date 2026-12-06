import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronIcon, SearchIcon } from '../components/icons';
import { ApiError } from '../api/client';
import { recordingApi } from '../api/recording';
import type { RecordingPage as RecordingView } from '../api/recordingsTypes';
import { useLiveEvent, useReReadOnLive } from '../realtime/hooks';
import { currentSegment } from './recording/currentSegment';
import { DeleteDialog } from './recording/DeleteDialog';
import { DetailsPanel } from './recording/DetailsPanel';
import { DownloadCard, DownloadMenu } from './recording/DownloadMenu';
import { findMatches } from './recording/findMatches';
import { Player } from './recording/Player';
import { RecordingSourceIcon } from './recordings/RecordingSourceIcon';
import { RenameTitle } from './recording/RenameTitle';
import { LineSelectionProvider } from './recording/speakers/LineSelectionProvider';
import { SelectionBar } from './recording/speakers/SelectionBar';
import { SpeakerShell } from './recording/speakers/SpeakerShell';
import { SpeakersCard } from './recording/speakers/SpeakersCard';
import { SpeakerTimeline } from './recording/speakers/SpeakerTimeline';
import { TranscriptView } from './recording/TranscriptView';
import { WebhooksBox } from './recording/WebhooksBox';

// While speakers are being found, the page reads the recording again this often, on top of the live event.
const speakersReloadMs = 3000;

type Load =
  | { state: 'loading' }
  | { state: 'missing' }
  | { state: 'failed'; message: string }
  | { state: 'ready'; recording: RecordingView };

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
      .then((recording) => mine === sequence.current && setLoad({ state: 'ready', recording }))
      .catch((e: unknown) => {
        if (mine !== sequence.current) return;
        if (e instanceof ApiError && e.status === 404) {
          setLoad({ state: 'missing' });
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

  if (load.state === 'loading') return <p className="text-meta text-ink-muted">Loading…</p>;
  if (load.state === 'missing') {
    return (
      <div className="grid gap-2">
        <h1 className="page-title">This recording isn't here</h1>
        <Link to="/" className="text-signal-text font-semibold">
          Back to recordings
        </Link>
      </div>
    );
  }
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
      onChanged={(recording) => {
        sequence.current += 1;
        setLoad({ state: 'ready', recording });
      }}
    />
  );
}

function RecordingBody({
  recording,
  onChanged,
}: {
  recording: RecordingView;
  onChanged: (recording: RecordingView) => void;
}) {
  const navigate = useNavigate();
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(-1);
  const [query, setQuery] = useState('');
  const [activeMatch, setActiveMatch] = useState(0);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const matches = useMemo(
    () =>
      findMatches(
        recording.segments.map((s) => s.text),
        query,
      ),
    [recording.segments, query],
  );

  function seek(startMs: number) {
    const element = audio.current;
    if (!element) return;
    element.currentTime = startMs / 1000;
    setPlaying(currentSegment(recording.segments, startMs));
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

  return (
    <SpeakerShell recording={recording} audioRef={audio} onSeek={seek} onChanged={onChanged}>
      <div className="grid gap-4">
        <nav className="flex items-center gap-1 text-sm text-ink-muted">
          <Link to="/" className="font-bold text-signal-text">
            Recordings
          </Link>
          <ChevronIcon size={14} />
          <span>{recording.title}</span>
        </nav>
        <div className="flex items-start justify-between gap-4">
          <RenameTitle
            title={recording.title}
            onSave={async (title) => onChanged(await recordingApi.rename(recording.id, title))}
          />
          <DownloadMenu
            id={recording.id}
            hasAudio={recording.audioUrl !== null}
            withSpeakerNames={recording.speakers.state === 'done'}
          />
        </div>
        <p className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <RecordingSourceIcon kind={recording.sourceKind} size={16} />
            {recording.sourceLabel}
          </span>
          <span>{recording.recordedLabel}</span>
          <span className="font-mono">{recording.lengthLabel}</span>
          <span className="font-mono">{recording.words.toLocaleString('en-US')} words</span>
          <span>{recording.language}</span>
        </p>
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

        <div className="panel p-3">
          {recording.audioUrl === null ? (
            <p className="text-ink-muted">Audio kept on the phone</p>
          ) : (
            <Player
              audioRef={audio}
              src={recording.audioUrl}
              onTime={(seconds) => setPlaying(currentSegment(recording.segments, seconds * 1000))}
            />
          )}
          <SpeakerTimeline />
        </div>

        <div className="grid items-start gap-4 lg:grid-cols-[1fr_300px]">
          <LineSelectionProvider>
            <section aria-label="Transcript" className="panel">
              <div className="flex items-center justify-between gap-3 border-b border-edge p-3">
                <span className="text-meta text-ink-muted">Click a line to play from there</span>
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
              <TranscriptView
                segments={recording.segments}
                playing={playing}
                matches={matches}
                activeMatch={activeMatch}
                onSeek={seek}
              />
            </section>
          </LineSelectionProvider>
          <div className="grid gap-4">
            <SpeakersCard />
            <DetailsPanel recording={recording} />
            <WebhooksBox
              recordingId={recording.id}
              webhooks={recording.webhooks}
              onChange={(webhooks) => onChanged({ ...recording, webhooks })}
            />
            <DownloadCard
              id={recording.id}
              hasAudio={recording.audioUrl !== null}
              withSpeakerNames={recording.speakers.state === 'done'}
            />
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              className="rounded-lg border border-danger bg-panel px-3 py-2 text-sm font-bold text-danger"
            >
              Delete recording
            </button>
          </div>
        </div>
      </div>
    </SpeakerShell>
  );
}
