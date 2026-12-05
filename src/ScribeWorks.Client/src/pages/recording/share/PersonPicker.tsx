import { useEffect, useId, useState } from 'react';
import { SearchIcon } from '../../../components/icons';
import { searchPeople } from '../../../api/sharing';
import type { PersonHit } from '../../../api/sharingTypes';
import { Avatar } from './Avatar';

const DEBOUNCE_MS = 250;
const MIN_QUERY = 2;

type Props = { addedIds: string[]; disabled: boolean; onAdd: (userId: string) => void };

// What a search returned, tagged with its query so a late or old answer is never offered for a newer query.
type Outcome = { q: string; people: PersonHit[] | null };

// Finds people on this server by name or email. Enter or a click adds; people already added aren't offered.
export function PersonPicker({ addedIds, disabled, onAdd }: Props) {
  const [query, setQuery] = useState('');
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [active, setActive] = useState(0);
  const listId = useId();
  const q = query.trim();

  useEffect(() => {
    if (q.length < MIN_QUERY) return;
    let stale = false;
    const timer = setTimeout(() => {
      searchPeople(q).then(
        (result) => {
          if (stale) return;
          setOutcome({ q, people: result.people });
          setActive(0);
        },
        () => {
          if (!stale) setOutcome({ q, people: null });
        },
      );
    }, DEBOUNCE_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [q]);

  const current = q.length >= MIN_QUERY && outcome?.q === q ? outcome : null;
  const searchFailed = current !== null && current.people === null;
  const offered = (current?.people ?? []).filter((h) => !addedIds.includes(h.userId));
  const open = !disabled && offered.length > 0;
  const optionId = (i: number) => `${listId}-${i}`;

  function add(hit: PersonHit) {
    setQuery('');
    onAdd(hit.userId);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (!open) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      add(offered[Math.min(active, offered.length - 1)]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, offered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    }
  }

  return (
    <div className="relative">
      <label className="flex items-center gap-2 rounded-lg border border-edge-strong bg-panel px-3 py-2">
        <SearchIcon className="size-4 text-ink-faint" />
        <input
          type="text"
          role="combobox"
          aria-label="Find people"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open ? optionId(active) : undefined}
          placeholder="Find people by name or email"
          value={query}
          disabled={disabled}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          className="w-full bg-transparent text-ink outline-none disabled:opacity-60"
        />
      </label>
      {searchFailed && (
        <p role="alert" className="mt-1 text-meta text-danger">
          Couldn&apos;t search for people.
        </p>
      )}
      <ul
        id={listId}
        role="listbox"
        aria-label="People found"
        hidden={!open}
        className="absolute inset-x-0 z-10 mt-1 overflow-hidden rounded-lg border border-edge bg-panel shadow-lg"
      >
        {offered.map((hit, i) => (
          <li
            key={hit.userId}
            id={optionId(i)}
            role="option"
            aria-selected={i === active}
            onClick={() => add(hit)}
            className={`flex cursor-pointer items-center gap-2 px-3 py-2 ${
              i === active ? 'bg-signal-soft' : ''
            }`}
          >
            <Avatar name={hit.name} />
            <span className="min-w-0 flex-1 truncate">
              <b className="text-ink">{hit.name}</b>{' '}
              <span className="text-meta text-ink-muted">{hit.email}</span>
            </span>
            {i === active && <span className="text-meta text-ink-muted">Enter to add</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
