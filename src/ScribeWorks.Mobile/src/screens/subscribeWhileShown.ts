import { AppState } from 'react-native';

// Calls `read` on each change while the app is on screen. In the background it only remembers that something changed,
// and reads once when the app comes back.
// React Native on Android mounts nothing while the app is in the background: every view a hidden screen makes waits in
// a queue, and all of them are built at once on return. A sync window changes rows with nobody looking, so a screen
// that kept drawing them ran the app out of memory when it was opened (SCR-1427).
export function subscribeWhileShown(
  subscribe: (listener: () => void) => () => void,
  read: () => void,
): () => void {
  let missed = false;
  const unsubscribe = subscribe(() => {
    if (AppState.currentState === 'background') missed = true;
    else read();
  });
  const appState = AppState.addEventListener('change', (state) => {
    if (state === 'background' || !missed) return;
    missed = false;
    read();
  });
  return () => {
    unsubscribe();
    appState.remove();
  };
}
