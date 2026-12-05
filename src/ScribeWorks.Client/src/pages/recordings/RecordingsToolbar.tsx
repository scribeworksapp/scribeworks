import type { SourceCount } from '../../api/recordingsTypes';

type Props = {
  search: string;
  onSearch: (value: string) => void;
  sources: SourceCount[];
  source: string;
  onSource: (kind: string) => void;
};

function chipClass(active: boolean): string {
  return `rounded-panel px-3 py-1 text-meta font-medium ${
    active ? 'bg-ink text-ground' : 'text-ink-muted hover:text-ink'
  }`;
}

export function RecordingsToolbar({ search, onSearch, sources, source, onSource }: Props) {
  const all = sources.reduce((sum, s) => sum + s.count, 0);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <input
        type="search"
        className="field w-72"
        placeholder="Search titles"
        aria-label="Search titles"
        value={search}
        onChange={(e) => onSearch(e.target.value)}
      />
      <div role="group" aria-label="Source" className="panel flex gap-1 p-0.5">
        <button
          type="button"
          aria-pressed={source === ''}
          className={chipClass(source === '')}
          onClick={() => onSource('')}
        >
          All <span className="font-mono">{all}</span>
        </button>
        {sources.map((s) => (
          <button
            key={s.kind}
            type="button"
            aria-pressed={source === s.kind}
            className={chipClass(source === s.kind)}
            onClick={() => onSource(s.kind)}
          >
            {s.label} <span className="font-mono">{s.count}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
