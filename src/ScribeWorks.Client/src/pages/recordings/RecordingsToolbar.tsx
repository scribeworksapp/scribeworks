import type { SourceCount, SummaryFilter } from '../../api/recordingsTypes';
import { SearchIcon } from '../../components/icons';
import { RecordingSourceIcon } from './RecordingSourceIcon';

type Props = {
  search: string;
  onSearch: (value: string) => void;
  sources: SourceCount[];
  source: string;
  onSource: (kind: string) => void;
  summary: SummaryFilter;
  onSummary: (value: SummaryFilter) => void;
};

const SUMMARY_OPTIONS: { value: SummaryFilter; label: string }[] = [
  { value: '', label: 'any' },
  { value: 'has', label: 'has one' },
  { value: 'none', label: 'none' },
  { value: 'failed', label: 'failed' },
];

function chipClass(active: boolean): string {
  return `inline-flex items-center gap-1.5 whitespace-nowrap border-r border-edge px-[11px] py-1.5 text-[12.5px] font-semibold last:border-r-0 ${
    active ? 'bg-ink text-ground' : 'text-ink-muted hover:text-ink'
  }`;
}

export function RecordingsToolbar({
  search,
  onSearch,
  sources,
  source,
  onSource,
  summary,
  onSummary,
}: Props) {
  const all = sources.reduce((sum, s) => sum + s.count, 0);
  return (
    <div className="flex flex-wrap items-center gap-[10px]">
      <label className="relative block w-[300px]">
        <SearchIcon
          size={15}
          className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint"
        />
        <input
          type="search"
          className="field w-full rounded-[9px] pl-[34px]"
          placeholder="Search titles and summaries"
          aria-label="Search titles and summaries"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
        />
      </label>
      <div
        role="group"
        aria-label="Source"
        className="inline-flex overflow-hidden rounded-[9px] border border-edge-strong bg-panel"
      >
        <button
          type="button"
          aria-pressed={source === ''}
          className={chipClass(source === '')}
          onClick={() => onSource('')}
        >
          All <span className="font-mono font-medium opacity-65">{all}</span>
        </button>
        {sources.map((s) => (
          <button
            key={s.kind}
            type="button"
            aria-pressed={source === s.kind}
            className={chipClass(source === s.kind)}
            onClick={() => onSource(s.kind)}
          >
            <RecordingSourceIcon kind={s.kind} size={14} />
            {s.label} <span className="font-mono font-medium opacity-65">{s.count}</span>
          </button>
        ))}
      </div>
      <label className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-ink-muted">
        Summary:
        <select
          className="field rounded-[9px]"
          value={summary}
          onChange={(e) => onSummary(e.target.value as SummaryFilter)}
        >
          {SUMMARY_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
