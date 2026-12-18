import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type KeyboardEvent,
  type SetStateAction,
} from 'react';
import { Link } from 'react-router-dom';
import { leastUsedTagColour, tagShades } from '@scribeworks/core';
import { tagsApi } from '../../../api/tags';
import type { TagInput, TagRow, TagView } from '../../../api/tagsTypes';
import type { SummaryCard } from '../../../api/summaryTypes';
import { CheckIcon, PlusIcon, TagIcon } from '../../../components/icons';
import { TagChip } from '../../../components/tags/TagChip';
import { TagDialog } from '../../../components/tags/TagDialog';
import { useTags } from '../../../components/tags/useTags';
import { useToast } from '../../../components/Toast';

type Props = {
  recordingId: string;
  // The page's live card and its setter. A change updates the latest card, not the one a click saw.
  summary: SummaryCard;
  onCard: Dispatch<SetStateAction<SummaryCard>>;
};

const byName = (a: TagView, b: TagView) => a.name.toLowerCase().localeCompare(b.name.toLowerCase());
const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

// W5 to W8: the recording's tags under the facts line. Null (a viewer) renders nothing and asks for nothing.
export function RecordingTags(props: Props) {
  if (props.summary.tags === null) return null;
  return <TagsRow {...props} tags={props.summary.tags} />;
}

function TagsRow({ recordingId, onCard, tags }: Props & { tags: TagView[] }) {
  const { page, reload } = useTags();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState<string | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);

  const rows = page?.rows ?? [];
  const canEdit = page !== null && rows.length > 0;
  if (!canEdit && tags.length === 0) return null;

  const setTags = (change: (current: TagView[]) => TagView[]) =>
    onCard((card) => (card.tags === null ? card : { ...card, tags: change(card.tags) }));
  const withTag = (tag: TagView) => (current: TagView[]) =>
    current.some((t) => t.id === tag.id) ? current : [...current, tag].sort(byName);
  const withoutTag = (tag: TagView) => (current: TagView[]) =>
    current.filter((t) => t.id !== tag.id);

  // Shows at once; goes to the server by itself, and goes back with the server's message if it is refused.
  async function put(tag: TagView) {
    setTags(withTag(tag));
    try {
      await tagsApi.putOn(recordingId, tag.id);
    } catch (e) {
      setTags(withoutTag(tag));
      toast.show({ message: message(e, `Couldn’t add ${tag.name}.`) });
    }
  }

  async function take(tag: TagView): Promise<boolean> {
    setTags(withoutTag(tag));
    try {
      await tagsApi.takeOff(recordingId, tag.id);
      return true;
    } catch (e) {
      setTags(withTag(tag));
      toast.show({ message: message(e, `Couldn’t remove ${tag.name}.`) });
      return false;
    }
  }

  async function remove(tag: TagView) {
    addButton.current?.focus();
    if (await take(tag)) {
      toast.show({
        message: `Removed ${tag.name}.`,
        action: { label: 'Undo', onClick: () => void put(tag) },
      });
    }
  }

  async function create(input: TagInput) {
    const row = await tagsApi.add(input);
    reload();
    const tag = { id: row.id, name: row.name, colour: row.colour };
    setCreating(null);
    setOpen(false);
    addButton.current?.focus();
    setTags(withTag(tag));
    try {
      await tagsApi.putOn(recordingId, tag.id);
      toast.show({ message: `Added ${tag.name} to your tags and to this recording.` });
    } catch (e) {
      setTags(withoutTag(tag));
      toast.show({
        message:
          `Added ${tag.name} to your tags, but couldn’t put it on this recording. ${message(e, '')}`.trim(),
      });
    }
  }

  return (
    <div className="relative flex flex-wrap items-center gap-2" data-testid="recording-tags">
      <TagIcon size={18} className="text-ink-muted" />
      {tags.map((tag) => (
        <TagChip
          key={tag.id}
          name={tag.name}
          colour={tag.colour}
          onRemove={canEdit ? () => void remove(tag) : undefined}
        />
      ))}
      {canEdit && (
        <button
          ref={addButton}
          type="button"
          className="inline-flex items-center gap-1 rounded-md border border-dashed border-edge-strong px-2 py-0.5 text-sm font-semibold text-ink-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-signal"
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          <PlusIcon size={14} />
          Tag
        </button>
      )}
      {canEdit && open && (
        <Picker
          rows={rows}
          fullLabel={page?.fullLabel ?? null}
          onTags={tags}
          onToggle={(tag, on) => void (on ? take(tag) : put(tag))}
          onNew={setCreating}
          onClose={() => {
            setOpen(false);
            addButton.current?.focus();
          }}
          onDismiss={() => setOpen(false)}
          trigger={addButton}
        />
      )}
      {creating !== null && (
        <TagDialog
          mode="add"
          initial={{
            name: creating,
            description: '',
            colour: leastUsedTagColour(rows.map((r) => r.colour)),
          }}
          note="It goes on your list and on this recording."
          onSave={create}
          onClose={() => {
            setCreating(null);
            setOpen(false);
            addButton.current?.focus();
          }}
        />
      )}
    </div>
  );
}

// The colour dot is the tag's text colour, so it stays visible on any picked colour.
function dotStyle(colour: string): CSSProperties {
  const { light, dark } = tagShades(colour);
  return { '--tag-fg-l': light.text, '--tag-fg-d': dark.text } as CSSProperties;
}

function Picker({
  rows,
  fullLabel,
  onTags,
  onToggle,
  onNew,
  onClose,
  onDismiss,
  trigger,
}: {
  rows: TagRow[];
  fullLabel: string | null;
  onTags: TagView[];
  onToggle: (tag: TagView, on: boolean) => void;
  onNew: (name: string) => void;
  onClose: () => void;
  onDismiss: () => void;
  trigger: React.RefObject<HTMLButtonElement | null>;
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const uid = useId();
  const listId = `${uid}-list`;
  const optionId = (i: number) => `${uid}-option-${i}`;
  const box = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    search.current?.focus();
    const onPress = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!box.current?.contains(target) && !trigger.current?.contains(target)) onDismiss();
    };
    document.addEventListener('pointerdown', onPress);
    return () => document.removeEventListener('pointerdown', onPress);
  }, [onDismiss, trigger]);

  const typed = query.trim().replace(/\s+/g, ' ');
  const needle = typed.toLowerCase();
  const shown = rows.filter((r) => r.name.toLowerCase().includes(needle));
  const exists = rows.some((r) => r.name.toLowerCase() === needle);
  const offerNew = typed !== '' && !exists;
  const showFull = offerNew && fullLabel !== null;
  const canNew = offerNew && fullLabel === null;
  const count = shown.length + (canNew ? 1 : 0);
  const at = Math.min(active, Math.max(count - 1, 0));
  const on = (id: string) => onTags.some((t) => t.id === id);

  function choose(index: number) {
    const row = shown[index];
    if (row) onToggle({ id: row.id, name: row.name, colour: row.colour }, on(row.id));
    else if (canNew && index === shown.length) onNew(typed);
  }

  function keys(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (count > 0) setActive((at + (event.key === 'ArrowDown' ? 1 : -1) + count) % count);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (count > 0) choose(at);
    }
  }

  return (
    <div
      ref={box}
      className="panel absolute left-0 top-full z-20 mt-2 grid w-[min(24rem,100%)] overflow-hidden"
      onKeyDown={keys}
      onBlur={(e) => {
        const next = e.relatedTarget as Node | null;
        if (next && !box.current?.contains(next) && next !== trigger.current) onDismiss();
      }}
    >
      <input
        ref={search}
        className="field m-2"
        placeholder="Find a tag"
        aria-label="Find a tag"
        role="combobox"
        aria-expanded
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={count > 0 ? optionId(at) : undefined}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
        }}
      />
      <ul
        id={listId}
        role="listbox"
        aria-multiselectable
        onMouseDown={(e) => e.preventDefault()}
        className="max-h-80 overflow-auto"
      >
        {shown.map((row, i) => {
          const checked = on(row.id);
          return (
            <li
              key={row.id}
              id={optionId(i)}
              role="option"
              aria-selected={checked}
              onClick={() => choose(i)}
              onMouseMove={() => setActive(i)}
              className={`flex cursor-pointer items-start gap-3 border-t border-edge-strong px-3 py-2 ${
                i === at ? 'bg-ground' : ''
              }`}
            >
              <span
                aria-hidden
                className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded border border-edge-strong"
              >
                {checked && <CheckIcon size={14} />}
              </span>
              <span className="grid min-w-0">
                <span className="flex items-center gap-2 font-semibold text-ink">
                  <span
                    aria-hidden
                    className="h-2.5 w-2.5 shrink-0 rounded-sm bg-[var(--tag-fg-l)] dark:bg-[var(--tag-fg-d)]"
                    style={dotStyle(row.colour)}
                  />
                  {row.name}
                </span>
                <span className="truncate text-sm text-ink-muted">
                  {row.description || 'No description, by hand only'}
                </span>
              </span>
            </li>
          );
        })}
        {canNew && (
          <li
            id={optionId(shown.length)}
            role="option"
            aria-selected={false}
            onClick={() => choose(shown.length)}
            onMouseMove={() => setActive(shown.length)}
            className={`cursor-pointer border-t border-edge-strong px-3 py-2 font-semibold text-signal-text ${
              at === shown.length ? 'bg-ground' : ''
            }`}
          >
            New tag “{typed}”
          </li>
        )}
      </ul>
      {showFull && (
        <p className="border-t border-edge-strong px-3 py-2 text-sm text-ink-muted">{fullLabel}</p>
      )}
      <div className="border-t border-edge-strong px-3 py-2">
        <Link to="/settings/tags" className="font-bold text-signal-text">
          Manage tags
        </Link>
      </div>
    </div>
  );
}
