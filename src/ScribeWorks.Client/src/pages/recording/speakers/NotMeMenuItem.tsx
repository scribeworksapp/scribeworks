import type { SpeakerRow } from '../../../api/recordingsTypes';
import { testIds } from './testIds';

// The ⋯ menu's "Not me", on a matched speaker only. onClose closes the menu.
// TODO: the Not me menu item and its call
export function NotMeMenuItem({ row }: { row: SpeakerRow; onClose: () => void }) {
  if (row.match !== 'matched') return null;
  return <span data-testid={testIds.notMeMenuItem} />;
}
