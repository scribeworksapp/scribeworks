import { useMemo } from 'react';
import { harness } from '../harnessState';
import { createFileSource, type FileSource } from '../../src/sources/file/fileSource';
import { createFakeFilePorts } from '../../src/sources/file/fakeFilePorts';

const sharedFileBytes = new Uint8Array(64).fill(7);

// The file source over the in-memory ports (the share sheet's file is the harness's own audio bytes). The readable files are
// harness.sharedAudio: by default the mock-up's voice note; a picture scene can name its own.
export function useFileSource(): FileSource {
  return useMemo(() => {
    const files = Object.fromEntries(
      Object.entries(harness.sharedAudio).map(([uri, { durationMs }]) => [
        uri,
        { data: sharedFileBytes, durationMs },
      ]),
    );
    const { ports } = createFakeFilePorts(files);
    return createFileSource(ports);
  }, []);
}
