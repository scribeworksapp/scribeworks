import type { TranscriptionAdminView } from '../../../api/transcriptionTypes';

type Props = { view: TranscriptionAdminView; onUpdated: (view: TranscriptionAdminView) => void };

// The card for hosted speech models (W4, W5). Empty until the cloud-models task fills it.
export function CloudModelsCard(props: Props) {
  void props;
  return <section aria-label="Cloud models" data-testid="cloud-models-card" />;
}
