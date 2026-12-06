import type { ChangesToken } from '../../../api/cleanupTypes';

// One word or phrase of the word diff. Each kind has its own mark besides colour:
// removed is struck through, added is underlined with a dotted line on a highlight,
// a vocabulary fix is underlined solid and tagged VOCAB with what was heard.
export function ChangeToken({ token }: { token: ChangesToken }) {
  switch (token.kind) {
    case 'same':
      return <>{token.text}</>;
    case 'removed':
      return (
        <del
          data-kind="removed"
          className="text-danger decoration-danger line-through"
          aria-label={`Removed: ${token.text}`}
        >
          {token.text}
        </del>
      );
    case 'added':
      return (
        <ins
          data-kind="added"
          className="rounded-sm bg-wait-soft text-ink underline decoration-wait decoration-dotted underline-offset-2"
          aria-label={`Added or reworded: ${token.text}`}
        >
          {token.text}
        </ins>
      );
    case 'vocab':
      return (
        <span data-kind="vocab">
          <span className="rounded-sm bg-info-soft text-ink underline decoration-info underline-offset-2">
            {token.text}
          </span>
          <span className="mx-1 rounded-sm border border-info px-1 text-[0.65rem] font-semibold align-middle text-info">
            VOCAB
          </span>
          {token.heardAs !== null && (
            <span className="text-meta text-ink-muted">heard “{token.heardAs}”</span>
          )}
        </span>
      );
  }
}
