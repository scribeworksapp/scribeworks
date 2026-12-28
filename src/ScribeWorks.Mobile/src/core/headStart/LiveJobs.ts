import type { LanguageSpan } from '../languages/spans';
import type { SpeakerTurn } from '../recordings/types';
import type { WindowResult } from '../speakers/Diarizer';
import type { HeadStartPiece } from './HeadStart';

// C3: the engine jobs the head start runs.
export interface LiveAudioRef {
  uri: string;
  dataOffset: number;
}

export interface AdvanceInput {
  audio: LiveAudioRef;
  toMs: number;
  // Joined over the windows so far; undefined = don't cut.
  turns?: SpeakerTurn[];
  // Where to cut instead of turns.
  cutTurns?: SpeakerTurn[];
  languages: readonly LanguageSpan[];
  // Asked before the engine loads and after every piece.
  keepGoing(): boolean;
}

export interface AdvanceResult {
  // Only the new ones.
  pieces: HeadStartPiece[];
  coveredToMs: number;
  decodeMs: number;
  vocabularyHints: boolean;
}

export interface LiveTranscription {
  advance(input: AdvanceInput): Promise<AdvanceResult>;
}

export interface LiveJobs {
  // mayStart is asked once the job has the turn. No = null, and nothing ran.
  findSpeakers(
    audio: LiveAudioRef,
    window: { index: number; startMs: number; endMs: number },
    mayStart: () => boolean,
  ): Promise<WindowResult | null>;
  // One per recording and model. Keeps the open phrase between calls. After keepGoing() said no it is not used again.
  transcription(modelId: string, fromMs: number): LiveTranscription;
}
