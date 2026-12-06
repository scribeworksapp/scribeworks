import type { ImportResult, VocabularyList } from '../../../api/vocabularyTypes';

export type ImportDialogProps = {
  list: VocabularyList;
  open: boolean;
  onClose: () => void;
  onImported: (result: ImportResult) => void;
};

// TODO: the CSV import: choose a file, preview the rows, import, and offer to clean up the affected recordings.
// Build it on components/Dialog, mounted while open.
export function ImportDialog(props: ImportDialogProps) {
  void props;
  return props.open ? <div data-testid="vocabulary-import-dialog" hidden /> : null;
}
