import type { AdminVoiceView } from '../../../../api/voiceProfileTypes';

export type AdminSharedCardProps = {
  view: AdminVoiceView;
  // The view the server answers with after the admin changes shared matching.
  onView: (view: AdminVoiceView) => void;
};

// Stand-in: renders nothing and is mounted nowhere. The AdminVoiceSection owner replaces it with the switch, checklist and places of shared matching.
export function AdminSharedCard(props: AdminSharedCardProps) {
  void props;
  return null;
}
