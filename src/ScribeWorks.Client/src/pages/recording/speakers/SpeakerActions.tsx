import { createContext, useContext } from 'react';
import type { RecordingPage } from '../../../api/recordingsTypes';

// What every speaker part of the recording page can ask of the page. SpeakerShell provides it.
export type SpeakerActionsValue = {
  recording: RecordingPage;
  // Where the player is, in milliseconds.
  currentMs: number;
  // Swap in the view a speaker command answered with.
  apply: (view: RecordingPage) => void;
  openName: (speakerId: string) => void;
  openMerge: (speakerId: string) => void;
  // A merge just happened: show the undo toast for the speaker that was merged away.
  merged: (speakerId: string) => void;
  // Play from here, as clicking a transcript line does.
  seek: (ms: number) => void;
  // Play from startMs and pause at endMs.
  playClip: (startMs: number, endMs: number) => void;
};

export const SpeakerActionsContext = createContext<SpeakerActionsValue | null>(null);

export function useSpeakerActions(): SpeakerActionsValue {
  const value = useContext(SpeakerActionsContext);
  if (value === null) throw new Error('useSpeakerActions needs a SpeakerShell above it');
  return value;
}
