import type { CleanupViewName } from '../../../api/cleanupTypes';
import { findMatches, type Match } from '../findMatches';

// The matches for the find box in the view being shown: raw texts in raw, clean texts in clean and changes.
// Segment numbers in a Match are positions in that view's texts.
// TODO: Changes searches the words that view shows (removed and added words), not just the clean text.
export function findInViews(
  view: CleanupViewName,
  rawTexts: string[],
  cleanTexts: string[],
  query: string,
): Match[] {
  return findMatches(view === 'raw' ? rawTexts : cleanTexts, query);
}
