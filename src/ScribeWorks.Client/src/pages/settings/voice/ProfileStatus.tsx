import type { VoiceProfilePage } from '../../../api/voiceProfileTypes';

export type ProfileStatusProps = {
  page: VoiceProfilePage;
  onCreate: () => void;
  onTest: () => void;
  onRemake: () => void;
  onReconsent: () => void;
  onDelete: () => void;
};

// TODO: the status card for each state, with its actions and notices
export function ProfileStatus(props: ProfileStatusProps) {
  void props;
  return <div data-testid="profile-status" />;
}
