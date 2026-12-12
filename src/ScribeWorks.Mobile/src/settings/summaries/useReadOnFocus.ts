import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect } from 'react';

// Runs a summary's read on mount and again each time the screen it lives on regains focus (the Settings list stays
// mounted under a group screen, so a change made there would otherwise show an old line). `read` returns its clean-up
// and must be stable (useCallback). The last value stays on screen while the read runs. Where there is no navigator
// (a unit test, the tab bar before it mounts) useFocusEffect does nothing and the mount read still runs.
export function useReadOnFocus(read: () => () => void): void {
  useEffect(() => read(), [read]);
  useFocusEffect(useCallback(() => read(), [read]));
}
