import { useEffect, useState } from 'react';
import { SearchIcon } from '../../../components/icons';
import { searchPeople } from '../../../api/sharing';
import type { PersonHit } from '../../../api/sharingTypes';
import { Avatar } from './Avatar';

const DEBOUNCE_MS = 250;
const MIN_QUERY = 2;

type Props = { addedIds: string[]; onAdd: (userId: string) => void };

// Finds people on this server by name or email. Enter or a click adds; people already added aren't offered.
export function PersonPicker({ addedIds, onAdd }: Props) {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<PersonHit[]>([]);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const q = query.trim();
    if (q.length < MIN_QUERY) return;
    let stale = false;
    const timer = setTimeout(() => {
      searchPeople(q)
        .then((result) => {
          if (stale) return;
          setHits(result.people);
          setActive(0);
        })
        .catch(() => {
          if (!stale) setHits([]);
        });
    }, DEBOUNCE_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query]);

  const searching = query.trim().length >= MIN_QUERY;
  const offered = searching ? hits.filter((h) => !addedIds.includes(h.userId)) : [];

  function add(hit: PersonHit) {
    setQuery('');
    setHits([]);
    onAdd(hit.userId);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (offered.length === 0) return;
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
          aria-label="Find people"
          placeholder="Find people by name or email"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          className="w-full bg-transparent text-ink outline-none"
        />
      </label>
      {offered.length > 0 && (
        <ul
          role="listbox"
          aria-label="People found"
          className="absolute inset-x-0 z-10 mt-1 overflow-hidden rounded-lg border border-edge bg-panel shadow-lg"
        >
          {offered.map((hit, i) => (
            <li
              key={hit.userId}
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
      )}
    </div>
  );
}
