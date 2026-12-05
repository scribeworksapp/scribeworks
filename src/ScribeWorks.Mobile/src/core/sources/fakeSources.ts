import type { RecordingSource, SourcesRegistry } from './types';

export function createFakeSources(): SourcesRegistry {
  const sources: RecordingSource[] = [
    { kind: 'mic', name: 'Phone mic', description: 'Record with this phone', route: '/record' },
    { kind: 'file', name: 'Audio file', description: 'Import an audio file', route: '/shared' },
    {
      kind: 'plaud',
      name: 'Plaud',
      description: 'Copy from a Plaud recorder',
      route: '/plaud/connect',
    },
  ];
  return { list: () => sources };
}
