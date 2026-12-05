import type { RecordingSource, SourcesRegistry } from '../core/sources/types';

const sources: RecordingSource[] = [
  {
    kind: 'mic',
    name: 'Phone microphone',
    description: 'Record with this phone',
    route: '/record',
  },
  {
    kind: 'file',
    name: 'Audio file',
    description: 'Import an audio file, or share one to ScribeWorks from any app',
    route: '/shared',
  },
  {
    kind: 'plaud',
    name: 'Plaud recorder',
    description: 'Copies over Bluetooth, no Plaud cloud',
    route: '/plaud/connect',
  },
];

// The sources v1 brings audio in from (D6), in the order the Sources screen lists them.
export function createSources(): SourcesRegistry {
  return { list: () => sources };
}
