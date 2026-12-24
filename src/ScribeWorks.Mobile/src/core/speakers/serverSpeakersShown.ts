import type { SpeakersState } from './SpeakersApi';

// Whether the server's speakers go on screen: once the run is done, and for a state this build doesn't know whenever
// the server sent rows (an unknown state never shows "finding speakers" and is never polled).
export function serverSpeakersShown(state: SpeakersState, rowCount: number): boolean {
  return state === 'done' || (state === 'unknown' && rowCount > 0);
}
