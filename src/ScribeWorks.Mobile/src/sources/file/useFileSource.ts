import { useMemo } from 'react';
import { createExpoFilePorts } from './expoFilePorts';
import { createFileSource, type FileSource } from './fileSource';

export function useFileSource(): FileSource {
  return useMemo(() => createFileSource(createExpoFilePorts()), []);
}
