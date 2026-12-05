import type { PowerPolicy } from '../core/transcribe/PowerPolicy';
import { createFakePowerPolicy } from '../core/transcribe/fakeTranscribe';

// TODO: replace with the device battery state
export function createPower(): PowerPolicy {
  return createFakePowerPolicy();
}
