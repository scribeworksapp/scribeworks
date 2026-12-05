import { useState, type RefObject } from 'react';
import { PauseIcon, PlayIcon, ReplayIcon } from '../../components/icons';

const speeds = [1, 1.5, 2];

// MM:SS under an hour, H:MM:SS over it; non-finite input (NaN before metadata loads) shows 00:00.
// Plain arithmetic on the element's seconds, no Date.
export function formatClock(totalSeconds: number): string {
  const whole = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = String(whole % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${String(m).padStart(2, '0')}:${s}`;
}

type Props = {
  audioRef: RefObject<HTMLAudioElement | null>;
  src: string;
  onTime: (seconds: number) => void;
};

// The custom player. A hidden <audio> element is the engine; this draws the controls.
export function Player({ audioRef, src, onTime }: Props) {
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);

  function toggle() {
    const element = audioRef.current;
    if (!element) return;
    if (element.paused) element.play().catch(() => undefined);
    else element.pause();
  }

  function cycleSpeed() {
    const next = speeds[(speeds.indexOf(speed) + 1) % speeds.length];
    setSpeed(next);
    if (audioRef.current) {
      audioRef.current.defaultPlaybackRate = next;
      audioRef.current.playbackRate = next;
    }
  }

  function seekTo(seconds: number) {
    const element = audioRef.current;
    if (!element) return;
    element.currentTime = Math.max(0, seconds);
    setTime(element.currentTime);
    onTime(element.currentTime);
  }

  const button =
    'inline-flex items-center justify-center rounded-full text-ink focus-visible:outline-2';
  return (
    <div className="flex items-center gap-3">
      <audio
        ref={audioRef}
        hidden
        preload="metadata"
        src={src}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onLoadedMetadata={(e) => {
          // A source reload resets the rate to the default; keep the chosen one.
          e.currentTarget.playbackRate = speed;
          setDuration(e.currentTarget.duration);
        }}
        onDurationChange={(e) => setDuration(e.currentTarget.duration)}
        onTimeUpdate={(e) => {
          setTime(e.currentTarget.currentTime);
          onTime(e.currentTarget.currentTime);
        }}
      />
      <button
        type="button"
        aria-label="Back 10 seconds"
        onClick={() => seekTo((audioRef.current?.currentTime ?? 0) - 10)}
        className={`${button} h-9 w-9`}
      >
        <ReplayIcon size={20} />
      </button>
      <button
        type="button"
        aria-label={playing ? 'Pause' : 'Play'}
        onClick={toggle}
        className={`${button} h-10 w-10 bg-ink text-panel`}
      >
        {playing ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
      </button>
      <input
        type="range"
        aria-label="Seek"
        min={0}
        max={Number.isFinite(duration) && duration > 0 ? duration : 0}
        step={0.1}
        value={Math.min(time, Number.isFinite(duration) ? duration : 0)}
        onChange={(e) => seekTo(Number(e.target.value))}
        className="min-w-0 flex-1 accent-signal"
      />
      <span className="font-mono text-meta whitespace-nowrap text-ink-muted">
        {formatClock(time)} / {formatClock(Number.isFinite(duration) ? duration : 0)}
      </span>
      <button
        type="button"
        aria-label="Playback speed"
        onClick={cycleSpeed}
        className="rounded-lg border border-edge-strong px-2 py-1 font-mono text-meta font-semibold text-ink"
      >
        {speed}x
      </button>
    </div>
  );
}
