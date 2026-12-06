import { requireNativeModule } from 'expo';
import { Platform } from 'react-native';
import type { ShareReferrer } from './src/ShareReferrer.types';

export type { ShareReferrer };

type Native = { getReferrer(): Promise<ShareReferrer | null> };

let native: Native | undefined;

// Which app shared the file the activity was last started with, or null when the OS doesn't say (iOS, no referrer, our
// own app) or anything fails. Never throws. Resolved on first use, so importing the app (and the Jest screen specs)
// doesn't need the native build.
export async function getShareReferrer(): Promise<ShareReferrer | null> {
  if (Platform.OS !== 'android') return null;
  try {
    native ??= requireNativeModule<Native>('ShareReferrer');
    return (await native.getReferrer()) ?? null;
  } catch {
    return null;
  }
}
