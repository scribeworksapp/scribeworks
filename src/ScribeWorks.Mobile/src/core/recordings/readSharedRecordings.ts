import { known } from '../compat/known';
import {
  serverRowAccesses,
  serverSourceKinds,
  type SharedRecordingsPage,
} from '../upload/RecordingsApi';

// The reply is parsed JSON, so each closed set goes through `known` before any screen sees it.
export function readSharedRecordings(reply: SharedRecordingsPage): SharedRecordingsPage {
  return {
    ...reply,
    rows: reply.rows.map((row) => ({
      ...row,
      sourceKind: known(serverSourceKinds, row.sourceKind),
      access: known(serverRowAccesses, row.access),
    })),
    sources: reply.sources.map((source) => ({
      ...source,
      kind: known(serverSourceKinds, source.kind),
    })),
  };
}
