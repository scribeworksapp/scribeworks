import type { RecordingSource, SourcesRegistry } from '../core/sources/types';
import { recordersAvailable } from '../plaud/recordersAvailable';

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
    name: 'Bluetooth voice recorder',
    description: 'Copies recordings over Bluetooth, straight to this phone',
    route: '/plaud/connect',
  },
];

// The sources v1 brings audio in from (D6), in the order the Sources screen lists them.
export function createSources(): SourcesRegistry {
  return {
    list: () => sources.filter((source) => source.kind !== 'plaud' || recordersAvailable()),
  };
}
