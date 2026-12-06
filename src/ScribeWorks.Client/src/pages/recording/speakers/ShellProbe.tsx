import { useRef, useState } from 'react';
import type { RecordingPage } from '../../../api/recordingsTypes';
import { useSpeakerActions } from './SpeakerActions';
import { SpeakerShell } from './SpeakerShell';

// For Shell.spec: a component that calls every action of the context.
export function ShellProbe({ next }: { next: RecordingPage }) {
  const actions = useSpeakerActions();
  const [first, second] = actions.recording.speakers.rows;
  return (
    <div>
      <p data-testid="probe-state">{actions.recording.speakers.state}</p>
      <p data-testid="probe-ms">{Math.round(actions.currentMs)}</p>
      <button onClick={() => actions.openName(first.id)}>Open name</button>
      <button onClick={() => actions.openMerge(second.id)}>Open merge</button>
      <button onClick={() => actions.merged(second.id)}>Merged</button>
      <button onClick={() => actions.merged(actions.recording.speakers.rows[2].id)}>
        Merged again
      </button>
      <button onClick={() => actions.apply(next)}>Apply</button>
      <button onClick={() => actions.playClip(1000, 2000)}>Play clip</button>
      <button onClick={() => actions.seek(5000)}>Seek</button>
    </div>
  );
}

// Mounts the shell as the page does, around a probe and a player-less audio element.
export function ShellProbeStory({
  recording,
  next,
}: {
  recording: RecordingPage;
  next: RecordingPage;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const [view, setView] = useState(recording);
  const [sought, setSought] = useState<number | null>(null);
  return (
    <>
      <audio ref={audio} src={view.audioUrl ?? undefined} />
      <p data-testid="probe-sought">{sought ?? 'none'}</p>
      <SpeakerShell recording={view} audioRef={audio} onSeek={setSought} onChanged={setView}>
        <ShellProbe next={next} />
      </SpeakerShell>
    </>
  );
}
