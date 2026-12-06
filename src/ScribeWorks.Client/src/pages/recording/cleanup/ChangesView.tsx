import { cleanupTestIds } from './testIds';

export type ChangesViewProps = {
  recordingId: string;
  onSeek: (startMs: number) => void;
};

// TODO: the Changes view: reads the word diff of the recording and shows removed, added and vocabulary words.
export function ChangesView(props: ChangesViewProps) {
  void props;
  return <div data-testid={cleanupTestIds.changesView} hidden />;
}
