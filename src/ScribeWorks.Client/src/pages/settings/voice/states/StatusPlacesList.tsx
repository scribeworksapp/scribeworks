import type { VoicePlace, VoiceProfilePage } from '../../../../api/voiceProfileTypes';
import { PhoneIcon, ServerIcon } from '../../../../components/icons';

function placeSubtitle(page: VoiceProfilePage, place: VoicePlace) {
  if (place.detailLabel) return place.detailLabel;
  return place.kind === 'server' ? page.serverName : (place.syncedLabel ?? '');
}

// Where it is on S7 and S8: same list as W5, with detailLabel on the server row when the contract sends it.
export function StatusPlacesList({ page }: { page: VoiceProfilePage }) {
  if (page.places.length === 0) return null;
  return (
    <section aria-labelledby="voice-status-places-title" className="grid gap-2">
      <h3
        id="voice-status-places-title"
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
            <span
              className={`row-span-2 col-start-3 justify-self-end rounded-full px-2 py-0.5 text-xs font-bold whitespace-nowrap ${
                place.stateLabel === 'Has it' ? 'bg-ok-soft text-ok' : 'bg-wait-soft text-wait'
              }`}
            >
              {place.stateLabel}
            </span>
            <span className="col-start-2 text-xs text-ink-muted">{placeSubtitle(page, place)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
