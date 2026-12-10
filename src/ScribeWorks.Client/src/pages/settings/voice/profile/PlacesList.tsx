import type { VoiceProfilePage } from '../../../../api/voiceProfileTypes';
import { PhoneIcon, ServerIcon } from '../../../../components/icons';

// "Where it is": the server and each phone, with what each holds and when it last synced.
export function PlacesList({ page }: { page: VoiceProfilePage }) {
  return (
    <section aria-labelledby="voice-places-title" className="grid gap-2">
      <h3 id="voice-places-title" className="text-base font-bold text-ink">
        Where it is
      </h3>
      <ul className="overflow-hidden rounded-panel border border-edge">
        {page.places.map((place) => (
          <li
            key={`${place.kind}-${place.name}`}
            data-testid="voice-place"
            className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-edge px-3 py-2.5 text-meta first:border-t-0"
          >
            <span className="inline-flex items-center gap-2 font-bold text-ink">
              {place.kind === 'server' ? (
                <ServerIcon className="size-4 text-ink-muted" />
              ) : (
                <PhoneIcon className="size-4 text-ink-muted" />
              )}
              {place.name}
              {place.kind === 'server' && (
                <span className="font-normal text-ink-muted">{page.serverName}</span>
              )}
              {place.current && <span className="font-normal text-ink-muted">This phone</span>}
            </span>
            <span className="text-ink">{place.stateLabel}</span>
            {place.syncedLabel !== null && (
              <span className="text-ink-muted">{place.syncedLabel}</span>
            )}
          </li>
        ))}
      </ul>
      <p className="text-meta text-ink-muted">
        A phone drops its copy when it signs out, or after 30 days without a sync. Phones are listed
        in Phones.
      </p>
    </section>
  );
}
