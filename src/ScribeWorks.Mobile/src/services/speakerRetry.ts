import * as Device from 'expo-device';
import type { SpeakerRetry } from '../core/speakers/SpeakerRetry';
import { createSpeakerRetry as createRetry, type SpeakerRetryDeps } from '../speakers/speakerRetry';

export function createSpeakerRetry(
  deps: Omit<SpeakerRetryDeps, 'phoneName' | 'deviceRamBytes'>,
): SpeakerRetry {
  return createRetry({
    ...deps,
    deviceRamBytes: Device.totalMemory ?? null,
    phoneName: Device.modelName ?? Device.deviceName ?? 'Phone',
  });
}
