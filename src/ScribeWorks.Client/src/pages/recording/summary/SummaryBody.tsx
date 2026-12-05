import { MicIcon } from '../../../components/icons';
import type { SummaryCard, SummaryItem } from '../../../api/summaryTypes';
import { summaryTestIds } from './testIds';

const ownerNote =
  'Owners are worked out from what was said, such as "Marco, what did you find?". Speakers are not identified yet, so check them.';

function hasOwner(item: SummaryItem) {
  return item.owner !== null || item.noOwnerSaid;
}

function Item({ item, onSeek }: { item: SummaryItem; onSeek: (ms: number) => void }) {
  const atMs = item.atMs;
  return (
    <li className="flex flex-wrap items-baseline gap-x-2">
      <span>{item.text}</span>
      {item.noOwnerSaid && <span className="text-meta text-ink-muted">No owner said</span>}
      {item.owner !== null && (
        <span className="inline-flex items-center gap-1 text-meta text-ink-dim">
          <MicIcon size={12} aria-label="Worked out from what was said" />
          {item.owner}
        </span>
      )}
      {atMs !== null && item.atLabel !== null && (
        <button
          type="button"
          className="font-mono text-meta text-signal-text hover:underline"
          onClick={() => onSeek(atMs)}
        >
          {item.atLabel}
        </button>
      )}
    </li>
  );
}

// The overview and the sections. Times seek the player (D10).
export function SummaryBody({ card, onSeek }: { card: SummaryCard; onSeek: (ms: number) => void }) {
  if (card.overview === null && card.sections.length === 0)
    return <div data-testid={summaryTestIds.body} />;
  return (
    <div data-testid={summaryTestIds.body} className="grid gap-4 p-4">
      {card.overview !== null && <p>{card.overview}</p>}
      {card.sections.map((section) => (
        <section key={section.heading} aria-label={section.heading} className="grid gap-1.5">
          <h3 className="text-meta uppercase tracking-wide text-ink-muted">{section.heading}</h3>
          {section.items.some(hasOwner) && <p className="text-meta text-ink-muted">{ownerNote}</p>}
          <ul className="grid list-disc gap-1.5 pl-5">
            {section.items.map((item, index) => (
              <Item key={index} item={item} onSeek={onSeek} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
