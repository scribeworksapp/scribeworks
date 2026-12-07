import type { AiWhere, PickerView } from '../../../../api/aiTypes';

export type ProviderOption = { id: string; name: string };

const contexts = [
  { value: '', label: 'Context: any' },
  { value: '8000', label: 'Context ≥ 8k' },
  { value: '32000', label: 'Context ≥ 32k' },
  { value: '128000', label: 'Context ≥ 128k' },
];
const sorts = [
  { value: 'cheapest', label: 'Cheapest first' },
  { value: 'context', label: 'Largest context first' },
  { value: 'name', label: 'Name' },
];

export function PickerFilters({
  counts,
  q,
  where,
  minContext,
  provider,
  sort,
  providers,
  onQ,
  onWhere,
  onMinContext,
  onProvider,
  onSort,
}: {
  counts: PickerView['counts'];
  q: string;
  where: AiWhere | '';
  minContext: string;
  provider: string;
  sort: string;
  providers: ProviderOption[];
  onQ: (value: string) => void;
  onWhere: (value: AiWhere | '') => void;
  onMinContext: (value: string) => void;
  onProvider: (value: string) => void;
  onSort: (value: string) => void;
}) {
  const tabs: { value: AiWhere | ''; label: string; count: number }[] = [
    { value: '', label: 'All', count: counts.all },
    { value: 'local', label: 'Local', count: counts.local },
    { value: 'cloud', label: 'Cloud', count: counts.cloud },
  ];
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="picker-filters">
      <input
        type="search"
        aria-label="Search models"
        data-testid="picker-search"
        placeholder={`Search ${counts.all} models`}
        value={q}
        onChange={(event) => onQ(event.target.value)}
      />
      <div role="group" aria-label="Where it runs" className="flex gap-1">
        {tabs.map((tab) => (
          <button
            key={tab.label}
            type="button"
            data-testid={`picker-where-${tab.value || 'all'}`}
            aria-pressed={where === tab.value}
            className={where === tab.value ? 'btn-signal' : 'btn-ghost'}
            onClick={() => onWhere(tab.value)}
          >
            {tab.label} {tab.value === '' ? '' : tab.count}
          </button>
        ))}
      </div>
      <select
        aria-label="Context"
        data-testid="picker-context"
        value={minContext}
        onChange={(event) => onMinContext(event.target.value)}
      >
        {contexts.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <select
        aria-label="Provider"
        data-testid="picker-provider"
        value={provider}
        onChange={(event) => onProvider(event.target.value)}
      >
        <option value="">Provider: any</option>
        {providers.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
      <select
        aria-label="Sort"
        data-testid="picker-sort"
        className="ml-auto"
        value={sort}
        onChange={(event) => onSort(event.target.value)}
      >
        {sorts.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
