import * as Device from 'expo-device';
import type { Stage } from '../core/pipeline/Pipeline';
import type { RecordingsApi } from '../core/upload/RecordingsApi';
import type { MobileDataOnce } from '../core/upload/MobileDataOnce';
import type { UploadSettings } from '../core/upload/UploadSettings';
import { networkAllowed, removeFile, sleep } from '../upload/deviceEdges';
import { createUploadStage as createStage } from '../upload/uploadStage';

export function createUploadStage(
  api: RecordingsApi,
  settings: UploadSettings,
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
    now: () => new Date().toISOString(),
  });
}
