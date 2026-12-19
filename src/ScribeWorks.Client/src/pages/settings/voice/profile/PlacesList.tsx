import type { VoiceProfilePage } from '../../../../api/voiceProfileTypes';
import { PhoneIcon, ServerIcon } from '../../../../components/icons';

// "Where it is": the server and each phone, with what each holds and when it last synced.
export function PlacesList({ page }: { page: VoiceProfilePage }) {
  return (
    <section aria-labelledby="voice-places-title" className="grid gap-2">
      <h3
        id="voice-places-title"
        className="text-xs font-bold tracking-wider text-ink-muted uppercase"
      >
        Where it is
      </h3>
      <ul className="overflow-hidden rounded-panel border border-edge bg-panel">
        {page.places.map((place) => (
          <li
            key={`${place.kind}-${place.name}`}
            data-testid="voice-place"
            className="grid grid-cols-[1.375rem_1fr_auto] items-center gap-x-2.5 gap-y-px border-t border-edge px-3 py-2.5 text-meta first:border-t-0"
          >
            <span className="row-span-2 text-ink-muted">
              {place.kind === 'server' ? (
                <ServerIcon className="size-4" />
              ) : (
                <PhoneIcon className="size-4" />
              )}
            </span>
            <b className="text-ink">{place.name}</b>
            {/* The contract carries no place state, so the colour follows the "Has it" label. */}
            <span
              className={`row-span-2 col-start-3 justify-self-end rounded-full px-2 py-0.5 text-xs font-bold whitespace-nowrap ${
                place.stateLabel === 'Has it' ? 'bg-ok-soft text-ok' : 'bg-wait-soft text-wait'
              }`}
            >
              {place.stateLabel}
            </span>
            <span className="col-start-2 text-xs text-ink-muted">
              {place.kind === 'server' ? page.serverName : place.syncedLabel}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-meta text-ink-muted">
        A phone drops its copy when it signs out, after 30 days without a sync, or when the app is
        reinstalled. Phones are listed in <span className="font-bold text-signal-text">Phones</span>
        .
      </p>
    </section>
  );
}
