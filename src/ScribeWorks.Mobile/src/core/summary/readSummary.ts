import { known } from '../compat/known';
import { summaryStates, type SummaryCard } from './types';

// The reply is parsed JSON, so the closed set goes through `known` before any screen sees it.
export function readSummary(reply: SummaryCard): SummaryCard {
  // An older server sends no tags at all; the screens see null for that, as for a recording that isn't the person's.
  return { ...reply, state: known(summaryStates, reply.state), tags: reply.tags ?? null };
}
