import type { ChangesLegendItem } from '../../../api/cleanupTypes';
import { ChangeToken } from './ChangeToken';

// Shows each kind of mark next to its label, using the same component the text uses.
export function ChangesLegend({ items }: { items: ChangesLegendItem[] }) {
  return (
    <ul
      aria-label="Legend"
      className="flex flex-wrap gap-x-4 gap-y-1 pl-0 text-meta text-ink-muted"
    >
      {items.map((item) => (
        <li key={item.kind}>
          <ChangeToken token={{ text: sample[item.kind], kind: item.kind, heardAs: null }} />{' '}
          {item.label}
        </li>
      ))}
    </ul>
  );
}

const sample: Record<ChangesLegendItem['kind'], string> = {
  same: 'plain',
  removed: 'struck',
  added: 'marked',
  vocab: 'underlined',
};
