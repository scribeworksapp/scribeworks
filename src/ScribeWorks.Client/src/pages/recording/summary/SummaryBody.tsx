import { useContext } from 'react';
import { MicIcon } from '../../../components/icons';
import type { SpeakerRow } from '../../../api/recordingsTypes';
import type { SummaryCard, SummaryItem } from '../../../api/summaryTypes';
import { SpeakerActionsContext } from '../speakers/SpeakerActions';
import { SpeakerAvatar } from '../speakers/SpeakerAvatar';
import { summaryTestIds } from './testIds';

const ownerNoteBase =
  'Owners are worked out from what was said, such as "Marco, what did you find?".';
const ownerNoteUnidentified = `${ownerNoteBase} Speakers are not identified yet, so check them.`;

function hasOwner(item: SummaryItem) {
  return item.owner !== null || item.noOwnerSaid;
}

function Time({ item, onSeek }: { item: SummaryItem; onSeek: (ms: number) => void }) {
  const atMs = item.atMs;
  if (atMs === null || item.atLabel === null) return null;
  return (
    <button
      type="button"
      className="ml-auto flex-none font-mono text-meta text-signal-text hover:underline"
      onClick={() => onSeek(atMs)}
    >
      {item.atLabel}
    </button>
  );
}

function OwnerChip({ item, speaker }: { item: SummaryItem; speaker: SpeakerRow | undefined }) {
  if (item.noOwnerSaid)
    return (
      <span className="flex-none rounded-full border border-dashed border-edge px-2 py-0.5 text-meta text-ink-muted">
        No owner said
      </span>
    );
  if (item.owner === null) return null;
  if (speaker !== undefined)
    return (
      <span
        data-testid="summary-owner-chip"
        className="inline-flex flex-none items-center gap-1.5 rounded-full border border-edge py-0.5 pr-2.5 pl-1 text-meta font-semibold text-ink"
      >
        <SpeakerAvatar row={speaker} size="sm" />
        {speaker.label}
      </span>
    );
  return (
    <span className="inline-flex flex-none items-center gap-1 text-meta text-ink-dim">
      <MicIcon size={12} aria-label="Worked out from what was said" />
      {item.owner}
    </span>
  );
}

function BulletItem({ item, onSeek }: { item: SummaryItem; onSeek: (ms: number) => void }) {
  return (
    <li>
      <div className="flex items-baseline gap-3">
        <span>{item.text}</span>
        <Time item={item} onSeek={onSeek} />
      </div>
    </li>
  );
}

function OwnerRow({
  item,
  onSeek,
  speaker,
}: {
  item: SummaryItem;
  onSeek: (ms: number) => void;
  speaker: SpeakerRow | undefined;
}) {
  return (
    <li className="flex items-center gap-3 border-b border-edge px-3 py-2 last:border-b-0">
      <span className="min-w-0 flex-1">{item.text}</span>
      <OwnerChip item={item} speaker={speaker} />
      <span className="w-12 flex-none text-right">
        <Time item={item} onSeek={onSeek} />
      </span>
    </li>
  );
}

// The overview and the sections. Times seek the player (D10). Sections whose items carry owners are
// action items (bordered rows); the rest sit in two columns.
export function SummaryBody({ card, onSeek }: { card: SummaryCard; onSeek: (ms: number) => void }) {
  const speakers = useContext(SpeakerActionsContext)?.recording.speakers;
  if (card.overview === null && card.sections.length === 0)
    return <div data-testid={summaryTestIds.body} />;
  const identified =
    speakers !== undefined && speakers.state === 'done' && speakers.rows.length > 0;
  const plain = card.sections.filter((section) => !section.items.some(hasOwner));
  const owned = card.sections.filter((section) => section.items.some(hasOwner));
  return (
    <div data-testid={summaryTestIds.body} className="grid gap-4 p-4">
      {card.overview !== null && <p>{card.overview}</p>}
      {plain.length > 0 && (
        <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
          {plain.map((section) => (
            <section
              key={section.heading}
              aria-label={section.heading}
              className="grid content-start gap-1.5"
            >
              <h3 className="text-meta uppercase tracking-wide text-ink-muted">
                {section.heading}
              </h3>
              <ul className="grid list-disc gap-1.5 pl-5">
                {section.items.map((item, index) => (
                  <BulletItem key={index} item={item} onSeek={onSeek} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      {owned.map((section) => (
        <section key={section.heading} aria-label={section.heading} className="grid gap-1.5">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h3 className="text-meta uppercase tracking-wide text-ink-muted">{section.heading}</h3>
            <p className="text-meta text-ink-muted">
              {identified ? ownerNoteBase : ownerNoteUnidentified}
            </p>
          </div>
          <ul className="rounded-md border border-edge">
            {section.items.map((item, index) => (
              <OwnerRow
                key={index}
                item={item}
                onSeek={onSeek}
                speaker={
                  item.ownerSpeakerId === null
                    ? undefined
                    : speakers?.rows.find((row) => row.id === item.ownerSpeakerId)
                }
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
