// Sample data for the clean-up pictures: the Changes view of "Weekly planning" and the vocabulary lists.
// The Changes view is worked out from the recording's own raw and clean text, so it always agrees with them.
import type { ChangesToken, ChangesView, CleanupView, DiffKind } from '../../src/api/cleanupTypes';
import type { TermRow, VocabularyPage } from '../../src/api/vocabularyTypes';
import { WEEKLY_PLANNING } from './recordings';

// The word without punctuation or capitals, so a change of punctuation or casing is not a change.
const plain = (word: string) => word.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

// Words that the vocabulary wrote the way the user asked.
const VOCAB_WORDS = ['Markdown'];

// A word diff of one line: the longest run of words that both texts share stays, the rest is removed or added.
function diffLine(raw: string, clean: string): ChangesToken[] {
  const a = raw.split(/\s+/);
  const b = clean.split(/\s+/);
  const common: number[][] = Array.from({ length: a.length + 1 }, () =>
    Array(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      common[i][j] =
        plain(a[i]) === plain(b[j])
          ? common[i + 1][j + 1] + 1
          : Math.max(common[i + 1][j], common[i][j + 1]);
  const tokens: ChangesToken[] = [];
  const push = (text: string, kind: DiffKind) => tokens.push({ text, kind, heardAs: null });
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && plain(a[i]) === plain(b[j])) {
      push(
        b[j],
        VOCAB_WORDS.includes(plain(b[j]).replace(/^./, (c) => c.toUpperCase())) ? 'vocab' : 'same',
      );
      i++;
      j++;
    } else if (i < a.length && (j === b.length || common[i + 1][j] >= common[i][j + 1])) {
      push(a[i++], 'removed');
    } else {
      push(b[j++], 'added');
    }
  }
  return tokens;
}

const cleanSegments = WEEKLY_PLANNING.cleanup.segments!;

export const CHANGES: ChangesView = {
  segments: WEEKLY_PLANNING.segments.map((raw, i) => ({
    index: raw.index,
    startMs: raw.startMs,
    timeLabel: raw.timeLabel.replace(/^00:/, ''),
    tokens: diffLine(raw.text, cleanSegments[i].text),
  })),
  legend: [
    { kind: 'same', label: 'Unchanged' },
    { kind: 'removed', label: 'Removed' },
    { kind: 'added', label: 'Added or reworded' },
    { kind: 'vocab', label: 'Fixed by your vocabulary' },
  ],
};

const count = (kind: DiffKind) =>
  CHANGES.segments.reduce((n, s) => n + s.tokens.filter((t) => t.kind === kind).length, 0);
const fixes = count('vocab');

// The recording with its clean-up card matching the Changes view.
export const WEEKLY_PLANNING_CLEANED = {
  ...WEEKLY_PLANNING,
  cleanup: {
    ...WEEKLY_PLANNING.cleanup,
    card: {
      ...WEEKLY_PLANNING.cleanup.card!,
      changesLabel: `${count('removed')} words removed · ${count('added')} rewrites`,
      vocabularyLabel: `${fixes} fix, ${fixes} word: Markdown`,
    },
  } satisfies CleanupView,
};

const term = (n: number, t: Partial<TermRow> & Pick<TermRow, 'writeAs'>): TermRow => ({
  id: `0b6f2f0e-6f51-4c1b-9d57-5d0c1f6a1a${String(n).padStart(2, '0')}`,
  heardAs: [],
  note: null,
  appliedLabel: '0',
  lastAppliedLabel: '—',
  addedLabel: '',
  addedByLabel: 'You',
  flags: [],
  cleaningCount: 0,
  ...t,
});

export const VOCABULARY_MINE: VocabularyPage = {
  list: 'mine',
  canEditServer: true,
  counts: { mine: 4, server: 2 },
  rows: [
    term(1, {
      writeAs: 'Markdown',
      heardAs: ['mark down'],
      appliedLabel: '6 in 3 recordings',
      lastAppliedLabel: 'Thu 3 Dec',
      addedLabel: '1 Dec · typed',
    }),
    term(2, {
      writeAs: 'MinIO',
      heardAs: ['min io', 'mini o'],
      note: 'Our object store',
      appliedLabel: '4 in 2 recordings',
      lastAppliedLabel: 'Wed 2 Dec',
      addedLabel: '1 Dec · typed',
    }),
    term(3, {
      writeAs: 'Priya Nair',
      heardAs: ['pria nair', 'preeya nair'],
      appliedLabel: '2 in 1 recording',
      lastAppliedLabel: 'Thu 3 Dec',
      addedLabel: '2 Dec · from a transcript',
    }),
    term(4, {
      writeAs: 'kubectl',
      heardAs: ['cube control'],
      appliedLabel: '0',
      addedLabel: '3 Dec · from a transcript',
    }),
  ],
  total: 4,
  moreLabel: '',
};

export const VOCABULARY_SERVER: VocabularyPage = {
  ...VOCABULARY_MINE,
  list: 'server',
  rows: [
    term(11, {
      writeAs: 'ScribeWorks',
      heardAs: ['scribe works'],
      appliedLabel: '12 in 5 recordings',
      lastAppliedLabel: 'Thu 3 Dec',
      addedLabel: '1 Dec · typed',
      addedByLabel: 'Alex Morgan',
    }),
    term(12, {
      writeAs: 'Raft',
      heardAs: ['raft consensus'],
      appliedLabel: '9 in 1 recording',
      lastAppliedLabel: 'Thu 3 Dec',
      addedLabel: '2 Dec · typed',
      addedByLabel: 'Alex Morgan',
    }),
  ],
  total: 2,
};
