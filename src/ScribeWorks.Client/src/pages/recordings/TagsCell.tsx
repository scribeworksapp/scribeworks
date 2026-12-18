import type { TagView } from '../../api/tagsTypes';
import { TagChip } from '../../components/tags/TagChip';

const SHOWN = 2;

type Props = {
  // null on someone else's recording: an empty cell.
  tags: TagView[] | null;
  activeId: string;
  // A click on a tag filters by it; a click on the active one clears the filter (an empty id).
  onPick: (id: string) => void;
};

// A row's tags: two small chips and "+n" for the rest. The tag being filtered by always shows, first.
export function TagsCell({ tags, activeId, onPick }: Props) {
  if (!tags || tags.length === 0) return null;
  const ordered = [...tags].sort((a, b) => Number(b.id === activeId) - Number(a.id === activeId));
  const rest = ordered.slice(SHOWN);
  const others = rest.map((t) => t.name).join(', ');
  return (
    <span className="inline-flex items-center gap-1.5">
      {ordered.slice(0, SHOWN).map((t) => (
        <TagChip
          key={t.id}
          name={t.name}
          colour={t.colour}
          size="sm"
          active={t.id === activeId}
          onClick={() => onPick(t.id === activeId ? '' : t.id)}
        />
      ))}
      {rest.length > 0 && (
        <span
          role="img"
          title={others}
          aria-label={`${rest.length} more: ${others}`}
          className="text-xs text-ink-muted"
        >
          +{rest.length}
        </span>
      )}
    </span>
  );
}
