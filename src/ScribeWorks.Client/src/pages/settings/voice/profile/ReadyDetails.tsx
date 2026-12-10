import type { ReactNode } from 'react';
import { consentRecordUrl } from '../../../../api/voiceProfile';
import type { VoiceProfilePage } from '../../../../api/voiceProfileTypes';
import { DownloadIcon } from '../../../../components/icons';
import { PlacesList } from './PlacesList';

type Props = {
  page: VoiceProfilePage;
  profile: NonNullable<VoiceProfilePage['profile']>;
  onTest: () => void;
  onRemake: () => void;
  onDelete: () => void;
};

function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[6rem_1fr] gap-3 border-t border-edge py-2 first:border-t-0">
      <dt className="text-ink-muted">{name}</dt>
      <dd className="text-ink">{children}</dd>
    </div>
  );
}

// W5: a profile that is made and in use.
export function ReadyDetails({ page, profile, onTest, onRemake, onDelete }: Props) {
  return (
    <>
      <dl className="text-meta">
        <Row name="Made">{profile.madeLabel}</Row>
        <Row name="How">{profile.howLabel}</Row>
        <Row name="Consent">
          <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>{profile.consentLabel}</span>
            <a
              href={consentRecordUrl}
              download
              className="inline-flex items-center gap-1 font-bold text-signal-text"
            >
              <DownloadIcon className="size-4" />
              Download your consent record
            </a>
          </span>
        </Row>
      </dl>
      <PlacesList page={page} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-ghost" onClick={onTest}>
          Test it
        </button>
        <button type="button" className="btn-ghost" onClick={onRemake}>
          Make it again
        </button>
        <button type="button" className="btn-ghost text-danger" onClick={onDelete}>
          Delete my voice profile
        </button>
      </div>
      <p className="text-meta text-ink-muted">{profile.expiresLabel}</p>
    </>
  );
}
