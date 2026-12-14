import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ApiError } from '../../../api/client';
import { improveTranscriptionApi } from '../../../api/improveTranscription';
import type { ImproveTranscriptionView } from '../../../api/improveTranscriptionTypes';
import { Dialog } from '../../../components/Dialog';
import {
  MicIcon,
  PencilIcon,
  ServerIcon,
  UsersIcon,
  WaveformIcon,
} from '../../../components/icons';
import type { SectionProps } from '../../SettingsPage';

// The five points, in the words of the mock-ups (W1, and P2 on the phone).
const points: { icon: ReactNode; title: string; text: string }[] = [
  {
    icon: <PencilIcon />,
    title: 'You can correct words on the web',
    text: 'Fix a wrong word in your own recordings. You never have to.',
  },
  {
    icon: <WaveformIcon />,
    title: 'Your recordings and corrections train the speech models here',
    text: 'They are used to test and train the models this server offers.',
  },
  {
    icon: <UsersIcon />,
    title: "This server's admins can see what you change",
    text: "The words before and after, whose recording it was and its date. They can't open the recording.",
  },
  {
    icon: <ServerIcon />,
    title: 'It stays on this server unless an admin exports it',
    text: 'An export has the audio of the lines you corrected. Nothing is sent to ScribeWorks.',
  },
  {
    icon: <MicIcon />,
    title: "Other people's voices are in your recordings too",
    text: "Make sure they're happy for you to use them this way.",
  },
];

function FivePoints() {
  return (
    <ul className="grid gap-3" data-testid="improve-points">
      {points.map((p) => (
        <li key={p.title} className="flex items-start gap-3">
          <span aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-ink-muted">
            {p.icon}
          </span>
          <span className="grid">
            <b className="text-ink">{p.title}</b>
            <span className="text-ink-muted">{p.text}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

const SAVE_FAILED = "Couldn't save. Try again.";

type Asking = 'on' | 'off' | null;

// The 409 codes the server answers with (C2). Each is a state the mock-ups draw, so the view is read again and
// rendered: W4 for no audio, nothing at all (W18) once the server switch is off.
const KNOWN_409 = ['no_audio_on_server', 'improve_transcription_off'];

// Settings > Improve transcription (W1 to W4). The switch never saves by itself: turning on opens the five points and
// saves only on Turn on, turning off asks first. A 409 that names a state the server draws reads the view again.
export function ImproveTranscriptionSection({ onImproveShownChange }: SectionProps) {
  const [view, setView] = useState<ImproveTranscriptionView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [asking, setAsking] = useState<Asking>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // Focus moves to the heading only after a save; on first load the page keeps the focus it has.
  const saved = useRef(false);

  useEffect(() => {
    let live = true;
    improveTranscriptionApi
      .get()
      .then((v) => {
        if (live) setView(v);
      })
      .catch(() => {
        if (live) setLoadError("Couldn't load this. Try again.");
      });
    return () => {
      live = false;
    };
  }, []);

  async function save(joined: boolean) {
    setBusy(true);
    setError(null);
    saved.current = true;
    try {
      setView(await improveTranscriptionApi.set(joined));
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && KNOWN_409.includes(e.message)) {
        try {
          const fresh = await improveTranscriptionApi.get();
          setView(fresh);
          // The Settings tab list follows the server's switch: it drops the tab once the switch is off.
          onImproveShownChange?.(fresh.shown);
        } catch {
          setError(SAVE_FAILED);
        }
      } else {
        setError(SAVE_FAILED);
      }
    } finally {
      setAsking(null);
      setBusy(false);
    }
  }

  const label = 'Help improve transcription';
  const noAudioNow = !!view && view.shown && !view.joined && !view.canJoin;
  // A 409 can leave the switch disabled under the focus the dialog hands back; the heading takes it instead.
  useEffect(() => {
    if (noAudioNow && saved.current) heading.current?.focus();
  }, [noAudioNow]);

  if (loadError) {
    return (
      <section aria-label={label} data-testid="improve-section">
        <p role="alert" className="text-meta text-danger">
          {loadError}
        </p>
      </section>
    );
  }
  if (!view) {
    return (
      <section aria-label={label} data-testid="improve-section">
        <p className="text-meta text-ink-muted">Loading…</p>
      </section>
    );
  }

  if (!view.shown) return null;

  const noAudio = !view.joined && !view.canJoin;
  const switchOn = view.joined;
  const status = view.joined
    ? view.sinceLabel
    : noAudio
      ? 'Needs at least one recording with its audio on this server'
      : 'Off. You can turn it off again at any time.';

  return (
    <section aria-label={label} data-testid="improve-section" className="grid gap-4">
      <div className="panel grid gap-4 p-6">
        <h2 ref={heading} tabIndex={-1} className="text-lg font-bold text-ink outline-none">
          {label}
        </h2>
        {!view.joined && !noAudio && (
          <>
            <p className="max-w-2xl text-meta text-ink-muted">
              Speech models get names and technical words wrong. If you join, you can fix those
              words, and this server learns from the fixes.
            </p>
            <FivePoints />
          </>
        )}
        <div
          className={`flex items-start justify-between gap-4 ${
            !view.joined && !noAudio ? 'border-t border-edge pt-4' : ''
          }`}
        >
          <span className="grid gap-0.5">
            <b id="improve-switch-label" className="text-ink">
              {label}
            </b>
            <span className="text-meta text-ink-muted">{status}</span>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={switchOn}
            aria-labelledby="improve-switch-label"
            disabled={busy || noAudio}
            onClick={() => setAsking(switchOn ? 'off' : 'on')}
            className={`relative mt-1 h-6 w-11 shrink-0 rounded-full transition-colors after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-panel after:transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal disabled:cursor-not-allowed disabled:opacity-60 ${
              switchOn ? 'bg-ok after:translate-x-5' : 'bg-edge-strong'
            }`}
          />
        </div>
        {view.joined && (
          <p className="rounded-lg bg-info-soft p-3 text-meta text-info">
            To fix a word, open one of your recordings, select the word and choose Correct.
          </p>
        )}
        {noAudio && view.needsAudioLabel && (
          <p className="rounded-lg bg-wait-soft p-3 text-meta text-wait">{view.needsAudioLabel}</p>
        )}
        {error && (
          <p role="alert" className="text-meta text-danger">
            {error}
          </p>
        )}
      </div>

      {asking === 'on' && (
        <Dialog
          title="Help improve transcription"
          onClose={() => !busy && setAsking(null)}
          className="max-w-xl"
        >
          <FivePoints />
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              className="btn-ghost"
              disabled={busy}
              onClick={() => setAsking(null)}
            >
              Not now
            </button>
            <button
              type="button"
              className="btn-signal"
              data-autofocus
              disabled={busy}
              onClick={() => void save(true)}
            >
              Turn on
            </button>
          </div>
        </Dialog>
      )}
      {asking === 'off' && (
        <Dialog
          title="Stop helping improve transcription?"
          role="alertdialog"
          onClose={() => !busy && setAsking(null)}
        >
          <p className="text-ink">
            The words you corrected stay corrected in your transcripts. You won&apos;t be able to
            correct more.
          </p>
          <p className="text-ink">
            Your recordings and corrections are left out of the admin page and of all training from
            now on. If you turn this on again, they count again.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              className="btn-ghost"
              data-autofocus
              onClick={() => setAsking(null)}
            >
              Keep it on
            </button>
            <button
              type="button"
              className="btn-signal"
              disabled={busy}
              onClick={() => void save(false)}
            >
              Turn off
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
