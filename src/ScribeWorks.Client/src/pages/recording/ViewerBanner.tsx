import { Icon } from '../../components/icons';

// W12: who shared this and what the viewer can do.
export function ViewerBanner({
  ownerName,
  sharedLabel,
}: {
  ownerName: string;
  sharedLabel: string | null;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-signal-soft px-4 py-3 text-ink-muted">
      <span className="inline-flex items-center gap-2">
        <Icon size={16}>
          <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
          <circle cx="12" cy="12" r="3" />
        </Icon>
        <span>
          <b className="text-ink">{ownerName}</b> shared this with you. You can view it.
        </span>
      </span>
      {sharedLabel && <span className="text-meta">{sharedLabel}</span>}
    </div>
  );
}
