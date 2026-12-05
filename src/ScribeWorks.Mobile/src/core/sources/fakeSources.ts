import type { RecordingSource, SourcesRegistry } from './types';

export function createFakeSources(): SourcesRegistry {
  const sources: RecordingSource[] = [
    {
      kind: 'mic',
      name: 'Phone microphone',
      description: 'Built in · record from the Recordings tab',
      route: '/record',
    },
    {
      kind: 'file',
      name: 'Files and Share',
      description: 'Import, or “Share to ScribeWorks” from any app',
      route: '/shared',
    },
    {
      kind: 'plaud',
      name: 'Plaud recorder',
      description: 'Note, Note Pro · copies over Bluetooth, no Plaud cloud',
      route: '/plaud/connect',
    },
  ];
  return { list: () => sources };
}
