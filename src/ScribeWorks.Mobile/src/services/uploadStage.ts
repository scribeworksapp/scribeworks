import * as Device from 'expo-device';
import type { Stage } from '../core/pipeline/Pipeline';
import type { SpeakerWindowStore } from '../core/speakers/SpeakerWindowStore';
import type { RecordingsApi } from '../core/upload/RecordingsApi';
import type { MobileDataOnce } from '../core/upload/MobileDataOnce';
import type { UploadSettings } from '../core/upload/UploadSettings';
import { networkAllowed, removeFile, sleep } from '../upload/deviceEdges';
import { createUploadStage as createStage } from '../upload/uploadStage';

export function createUploadStage(
  api: RecordingsApi,
  settings: UploadSettings,
  windows: SpeakerWindowStore,
  mobileDataOnce?: MobileDataOnce,
): Stage {
  return createStage({
    api,
    settings,
    mobileDataOnce,
    phoneName: Device.modelName ?? Device.deviceName ?? 'Phone',
    networkAllowed,
    sleep,
    random: Math.random,
    removeFile,
    windows,
    now: () => new Date().toISOString(),
  });
}
