import type { PowerPolicy } from '../core/transcribe/PowerPolicy';
import { createExpoPowerPolicy } from '../transcribe/expoPowerPolicy';

export function createPower(): PowerPolicy {
  return createExpoPowerPolicy();
}
