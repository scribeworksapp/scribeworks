import type { VoiceProfilePage } from '../../../api/voiceProfileTypes';
import { AlertIcon, LockIcon, RotateIcon } from '../../../components/icons';
import { NoneDetails } from './profile/NoneDetails';
import { ReadyDetails } from './profile/ReadyDetails';
import { RetentionLinks } from './profile/RetentionLinks';
import { StatePill } from './profile/StatePill';
import { StatusPlacesList } from './states/StatusPlacesList';
import { VoiceNotice } from './states/VoiceNotice';

export type ProfileStatusProps = {
  page: VoiceProfilePage;
  onPage: (page: VoiceProfilePage) => void;
  onCreate: () => void;
  onTest: () => void;
  onRemake: () => void;
  onReconsent: () => void;
  onDelete: () => void;
};

function Body({
  page,
  onPage,
  onCreate,
  onTest,
  onRemake,
  onReconsent,
  onDelete,
}: ProfileStatusProps) {
  switch (page.state) {
    case 'off':
      return page.deletedLabel !== null ? (
        <VoiceNotice
          icon={<LockIcon className="size-4" />}
          title="Your voice profile was deleted"
          line={page.deletedLabel}
        />
      ) : (
        <VoiceNotice icon={<LockIcon className="size-4" />} title={page.offLabel ?? ''} />
      );
    case 'none':
      return <NoneDetails onCreate={onCreate} />;
    case 'ready':
      return page.profile ? (
        <ReadyDetails
          page={page}
          profile={page.profile}
          onPage={onPage}
          onTest={onTest}
          onRemake={onRemake}
          onDelete={onDelete}
        />
      ) : null;
    case 'needs_remake':
      return <RemakeBody page={page} onRemake={onRemake} />;
    case 'needs_consent':
      return (
        <>
          <VoiceNotice
            icon={<AlertIcon className="size-4" />}
            title={page.reconsentLabel ?? ''}
            action={{ label: 'Review and sign again', onClick: onReconsent }}
          />
          <StatusPlacesList page={page} />
        </>
      );
  }
}

function RemakeBody({ page, onRemake }: Pick<ProfileStatusProps, 'page' | 'onRemake'>) {
  return (
    <>
      <VoiceNotice
        icon={<RotateIcon className="size-4" />}
        title="Make your profile again"
        line={page.remakeLabel ?? ''}
        action={{ label: 'Make it again', onClick: onRemake }}
      />
      <StatusPlacesList page={page} />
    </>
  );
}

// Settings > Voice profile in every state (W1, W5, S2, S3, S7). Every word that depends on the person is the
// server's label; this only lays them out.
export function ProfileStatus(props: ProfileStatusProps) {
  const { page } = props;
  return (
    <section
      data-testid="profile-status"
      aria-labelledby="voice-profile-title"
      className="panel grid gap-3.5 px-6 py-[22px]"
    >
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="voice-profile-title" className="text-lg font-bold text-ink">
          Your voice profile
        </h2>
        <StatePill state={page.state} />
      </div>
      <Body {...props} />
      {page.state !== 'off' && page.state !== 'ready' && <RetentionLinks page={page} />}
    </section>
  );
}
