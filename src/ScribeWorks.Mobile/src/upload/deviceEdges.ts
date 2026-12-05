import NetInfo from '@react-native-community/netinfo';
import { File } from 'expo-file-system';

export async function networkAllowed(useMobileData: boolean): Promise<boolean> {
  const state = await NetInfo.fetch();
  if (!state.isConnected || state.isInternetReachable === false) return false;
  return useMobileData || state.type === 'wifi' || state.type === 'ethernet';
}

export function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new Error('Aborted'));
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Aborted'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function removeFile(uri: string): Promise<void> {
  const file = new File(uri);
  if (file.exists) file.delete();
}
