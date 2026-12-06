import type { LocalRecording } from '../../core/recordings/types';
import type { SourceKind } from '../../core/sources/types';

// The recordings whose source is `kind` (all sources when null) and whose title contains `query`, ignoring case and
// surrounding spaces. An empty query matches every title.
export function filterRecordings(
  rows: LocalRecording[],
  kind: SourceKind | null,
  query: string,
): LocalRecording[] {
  const needle = query.trim().toLowerCase();
  return rows.filter(
    (r) => (kind === null || r.sourceKind === kind) && r.title.toLowerCase().includes(needle),
  );
}
