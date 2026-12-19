import type { VoiceProfilePage } from '../../../../api/voiceProfileTypes';

export type WhereNamedProps = {
  page: VoiceProfilePage;
  // The page the server answers with after the person changes their choice.
  onPage: (page: VoiceProfilePage) => void;
};

// Stand-in: renders nothing and is mounted nowhere. The ReadyDetails owner replaces it with the shared choice and where the person has been named.
export function WhereNamed(props: WhereNamedProps) {
  void props;
  return null;
}
