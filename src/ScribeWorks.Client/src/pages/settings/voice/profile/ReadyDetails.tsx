import type { ReactNode } from 'react';
import { consentRecordUrl } from '../../../../api/voiceProfile';
import type { VoiceProfilePage } from '../../../../api/voiceProfileTypes';
import { DownloadIcon, MicIcon, RotateIcon } from '../../../../components/icons';
import { ExpiryLine } from './ExpiryLine';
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
    <>
      <dt className="text-ink-muted">{name}</dt>
      <dd className="text-ink">{children}</dd>
    </>
  );
}

// W5: a profile that is made and in use.
export function ReadyDetails({ page, profile, onTest, onRemake, onDelete }: Props) {
  return (
    <>
      <dl className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-3.5 gap-y-1.5 text-meta">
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
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn-ghost inline-flex items-center gap-2" onClick={onTest}>
          <MicIcon className="size-4" />
          Test it
        </button>
        <button
          type="button"
          className="btn-ghost inline-flex items-center gap-2"
          onClick={onRemake}
        >
          <RotateIcon className="size-4" />
          Make it again
        </button>
        <span className="flex-1" />
        <button type="button" className="btn-ghost border-danger text-danger" onClick={onDelete}>
          Delete my voice profile
        </button>
      </div>
      <ExpiryLine label={profile.expiresLabel} lawUrl={page.consent.lawUrl} />
    </>
  );
}
