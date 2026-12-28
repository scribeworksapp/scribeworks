import type { SpeakerTurn } from '../recordings/types';
import type { WindowResult } from './Diarizer';
import { joinWindows } from './speakerJoin';
import type { JoinWindowsOptions } from './speakerJoin';
import { APART_SECONDS, JOIN_THRESHOLD } from './speakerTuning';

// How a speech model gets the similar-voices rule (SCR-1817 C4). 'rule': its audio is cut at the rule's turns, which
// also name the speakers. 'whole-lines' and 'split-lines': it is cut at the turns of the join without the rule and the
// rule's turns only name the lines; 'split-lines' also splits a line that holds two of them, by the token times.
export type SpeakerVersion = 'rule' | 'whole-lines' | 'split-lines';

const VERSIONS: Record<string, SpeakerVersion> = {
  'gigaspeech2-thai': 'split-lines',
  'parakeet-tdt-0.6b-int8': 'split-lines',
  'whisper-small': 'rule',
  'sense-voice-small': 'rule',
};

export function speakerVersion(modelId: string): SpeakerVersion {
  return VERSIONS[modelId] ?? 'rule';
}

// The turns to cut a model's audio at where the rule only names the speakers: the join without the rule. Undefined cuts
// at the rule's turns: the model keeps the rule, or there is no window to join.
export function cutTurnsFor(
  modelId: string,
  windows: WindowResult[],
  options: Pick<JoinWindowsOptions, 'numClusters' | 'minShare' | 'minSeconds'>,
): SpeakerTurn[] | undefined {
  if (speakerVersion(modelId) === 'rule' || windows.length === 0) return undefined;
  return joinWindows(windows, {
    ...options,
    threshold: JOIN_THRESHOLD,
    apartSeconds: APART_SECONDS,
    apartThreshold: JOIN_THRESHOLD,
  }).turns;
}
