import { backgroundCopyNative } from '../../../modules/background-copy';
import type { BackgroundCopyHost } from './BackgroundCopyHost';

export function createAndroidBackgroundHost(): BackgroundCopyHost {
  return {
    registerScan: (serials) => backgroundCopyNative().registerScan(serials),
    unregisterScan: () => backgroundCopyNative().unregisterScan(),
    showProgress: (text, done, total) => backgroundCopyNative().showProgress(text, done, total),
    stopService: () => backgroundCopyNative().stopService(),
  };
}
