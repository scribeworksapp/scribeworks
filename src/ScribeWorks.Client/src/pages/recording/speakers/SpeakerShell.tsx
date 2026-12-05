import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { RecordingPage } from '../../../api/recordingsTypes';
import { MergeSpeakerDialog } from './MergeSpeakerDialog';
import { NameSpeakerDialog } from './NameSpeakerDialog';
import { SpeakerActionsContext, type SpeakerActionsValue } from './SpeakerActions';
import { UndoMergeToast } from './UndoMergeToast';

type Props = {
  recording: RecordingPage;
  audioRef: RefObject<HTMLAudioElement | null>;
  // Play from here, as clicking a transcript line does.
  onSeek: (ms: number) => void;
  // A speaker command answered with a new view.
  onChanged: (view: RecordingPage) => void;
  children: ReactNode;
};

type Dialog = { kind: 'name' | 'merge'; speakerId: string };

// Provides SpeakerActions to the page and holds which dialog is open and the speaker just merged (for the undo toast).
export function SpeakerShell({ recording, audioRef, onSeek, onChanged, children }: Props) {
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [lastMerged, setLastMerged] = useState<string | null>(null);
  const [currentMs, setCurrentMs] = useState(0);
  const clip = useRef<{ startMs: number; endMs: number } | null>(null);
  const hasAudio = recording.audioUrl !== null;

  // currentMs follows the player, and a clip pauses it when it reaches the clip's end.
  useEffect(() => {
    const element = audioRef.current;
    if (!element) return;
    const follow = () => {
      const ms = element.currentTime * 1000;
      setCurrentMs(ms);
      if (clip.current !== null && ms >= clip.current.endMs) {
        clip.current = null;
        element.pause();
      }
    };
    // A jump to somewhere outside the clip, or a pause, ends the clip.
    const leave = () => {
      const ms = element.currentTime * 1000;
      if (clip.current !== null && (ms < clip.current.startMs || ms > clip.current.endMs))
        clip.current = null;
      follow();
    };
    const forget = () => {
      clip.current = null;
    };
    element.addEventListener('timeupdate', follow);
    element.addEventListener('seeked', leave);
    element.addEventListener('pause', forget);
    return () => {
      element.removeEventListener('timeupdate', follow);
      element.removeEventListener('seeked', leave);
      element.removeEventListener('pause', forget);
    };
  }, [audioRef, hasAudio]);

  const value = useMemo<SpeakerActionsValue>(
    () => ({
      recording,
      currentMs,
      apply: onChanged,
      openName: (speakerId) => setDialog({ kind: 'name', speakerId }),
      openMerge: (speakerId) => setDialog({ kind: 'merge', speakerId }),
      merged: setLastMerged,
      seek: onSeek,
      playClip: (startMs, endMs) => {
        const element = audioRef.current;
        if (!element) return;
        clip.current = { startMs, endMs };
        element.currentTime = startMs / 1000;
        setCurrentMs(startMs);
        // A play() the browser refuses (autoplay policy) leaves the clip unplayed.
        element.play().catch(() => undefined);
      },
    }),
    [recording, currentMs, onChanged, onSeek, audioRef],
  );

  return (
    <SpeakerActionsContext.Provider value={value}>
      {children}
      {dialog?.kind === 'name' && (
        <NameSpeakerDialog speakerId={dialog.speakerId} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'merge' && (
        <MergeSpeakerDialog speakerId={dialog.speakerId} onClose={() => setDialog(null)} />
      )}
      {lastMerged !== null && (
        <UndoMergeToast speakerId={lastMerged} onDone={() => setLastMerged(null)} />
      )}
    </SpeakerActionsContext.Provider>
  );
}
