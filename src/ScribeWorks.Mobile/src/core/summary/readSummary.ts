import { known } from '../compat/known';
import { summaryStates, type SummaryCard } from './types';

// The reply is parsed JSON, so the closed set goes through `known` before any screen sees it.
export function readSummary(reply: SummaryCard): SummaryCard {
  return { ...reply, state: known(summaryStates, reply.state) };
}
