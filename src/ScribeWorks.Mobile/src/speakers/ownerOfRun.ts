import type { WindowResult } from '../core/speakers/Diarizer';
import type { PhoneSpeakers } from '../core/recordings/types';
import { EMBEDDING_MODEL_SHA } from '../core/voice/embeddingModel';
import { joinedCentroids } from '../core/voice/joinedCentroids';
import { ownerSpeaker } from '../core/voice/ownerSpeaker';
import type { VoicePrintStore } from '../core/voice/VoicePrintStore';

// Which of the speakers a run found is the phone's owner (D19), or null. Never throws: a locked or broken store must
// not fail the run. Only the hint leaves the phone, never the print (D20).
export async function ownerOfRun(
  windows: WindowResult[],
  speakerOf: Map<string, number>,
  voicePrints: VoicePrintStore,
): Promise<PhoneSpeakers['owner']> {
  try {
    const stored = await voicePrints.load();
    if (!stored || stored.modelSha !== EMBEDDING_MODEL_SHA) return null;
    const found = ownerSpeaker(
      joinedCentroids(windows, speakerOf),
      Float32Array.from(stored.print),
      {
        matchAt: stored.matchAt,
        marginAt: stored.marginAt,
      },
    );
    return found ? { number: found.number, score: found.score, modelSha: stored.modelSha } : null;
  } catch {
    return null;
  }
}
