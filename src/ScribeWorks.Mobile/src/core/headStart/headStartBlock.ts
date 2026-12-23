import type { ModelInfo } from '../transcribe/ModelStore';

export const HEAD_START_MIN_RAM_BYTES = 5_000_000_000;

// Why the head start can't run with this model on this phone; null when nothing stops it. An unknown amount of memory
// is not a reason.
export function headStartBlock({
  model,
  ramBytes,
}: {
  model: Pick<ModelInfo, 'whileRecording'>;
  ramBytes: number | null | undefined;
}): 'model' | 'memory' | null {
  if (model.whileRecording !== true) return 'model';
  if (ramBytes != null && ramBytes < HEAD_START_MIN_RAM_BYTES) return 'memory';
  return null;
}
