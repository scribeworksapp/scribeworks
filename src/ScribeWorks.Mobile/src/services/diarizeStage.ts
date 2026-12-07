import * as Device from 'expo-device';
import type { Stage } from '../core/pipeline/Pipeline';
import { createDiarizeStage as createStage, type DiarizeStageDeps } from '../speakers/diarizeStage';

// The stage shares the app's repo, decoder, power and thermal policies, so createServices passes them in; the phone's
// RAM is read here.
export function createDiarizeStage(deps: Omit<DiarizeStageDeps, 'deviceRamBytes'>): Stage {
  return createStage({ ...deps, deviceRamBytes: Device.totalMemory ?? null });
}
