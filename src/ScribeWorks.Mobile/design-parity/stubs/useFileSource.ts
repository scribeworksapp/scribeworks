import { useMemo } from 'react';
import { createFileSource, type FileSource } from '../../src/sources/file/fileSource';
import { createFakeFilePorts } from '../../src/sources/file/fakeFilePorts';

const sharedFileBytes = new Uint8Array(64).fill(7);

// The file source over the in-memory ports (the share sheet's file is the harness's own audio bytes).
export function useFileSource(): FileSource {
  return useMemo(() => {
    const { ports } = createFakeFilePorts({
      'file:///shared/PTT-20261202-WA0007.opus': { data: sharedFileBytes, durationMs: 764000 },
    });
    return createFileSource(ports);
  }, []);
}
