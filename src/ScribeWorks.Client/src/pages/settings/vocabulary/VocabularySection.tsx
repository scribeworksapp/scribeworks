import { useState } from 'react';
import type { VocabularyList } from '../../../api/vocabularyTypes';
import { ImportDialog } from './ImportDialog';

// Settings > Vocabulary.
// TODO: the list of words (yours and the server's), search, add, edit, delete, export and the clean-up offer.
export function VocabularySection() {
  // TODO: the list chosen in the section's tabs; until they exist it is your own.
  const [list] = useState<VocabularyList>('mine');
  const [importing, setImporting] = useState(false);
  return (
    <section data-testid="vocabulary-section" aria-label="Vocabulary">
      <button
        type="button"
        onClick={() => setImporting(true)}
        className="rounded-lg border border-edge-strong bg-panel px-3 py-2 text-sm font-bold text-ink"
      >
        Import CSV
      </button>
      <ImportDialog
        list={list}
        open={importing}
        onClose={() => setImporting(false)}
        onImported={() => setImporting(false)}
      />
    </section>
  );
}
