import NetInfo from '@react-native-community/netinfo';
import { AppState, Platform } from 'react-native';
import type { HostEnv } from './host';

// The host's view of the running React Native app. Kept apart from host.ts so the host runs under Vitest.
export const rnHostEnv: HostEnv = {
  platform: Platform.OS === 'ios' ? 'ios' : 'android',
  appState: () => AppState.currentState ?? 'unknown',
  onAppState(listener) {
    const subscription = AppState.addEventListener('change', listener);
    return () => subscription.remove();
  },
  onNetwork: (listener) => NetInfo.addEventListener(() => listener()),
  now: () => Date.now(),
};
