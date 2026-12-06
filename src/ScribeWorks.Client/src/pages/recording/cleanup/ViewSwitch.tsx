import type { CleanupView, CleanupViewName } from '../../../api/cleanupTypes';
import { cleanupTestIds } from './testIds';

export type ViewSwitchProps = {
  view: CleanupViewName;
  onChange: (view: CleanupViewName) => void;
  cleanup: CleanupView;
};

const tabs: { name: CleanupViewName; label: string }[] = [
  { name: 'clean', label: 'Clean' },
  { name: 'changes', label: 'Changes' },
  { name: 'raw', label: 'Raw' },
];

// Clean, Changes and Raw. Clean and Changes need clean text, so they are disabled unless the state is ready or partial.
export function ViewSwitch({ view, onChange, cleanup }: ViewSwitchProps) {
  const hasCleanText = cleanup.state === 'ready' || cleanup.state === 'partial';
  return (
    <div
      data-testid={cleanupTestIds.viewSwitch}
      role="group"
      aria-label="Transcript version"
      className="mr-3 inline-flex rounded-panel border border-edge-strong p-0.5"
    >
      {tabs.map(({ name, label }) => {
        const disabled = name !== 'raw' && !hasCleanText;
        const selected = view === name;
        return (
          <button
            key={name}
            type="button"
            aria-pressed={selected}
            disabled={disabled}
            onClick={() => onChange(name)}
            className={`rounded-[6px] px-3 py-1 text-meta font-medium transition-colors focus-visible:outline-2 focus-visible:outline-signal disabled:cursor-not-allowed disabled:opacity-40 ${
              selected ? 'bg-signal text-signal-ink' : 'text-ink-muted hover:text-ink'
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
