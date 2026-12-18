import type { TranscriptionAdminView } from '../../../api/transcriptionTypes';

type Props = { view: TranscriptionAdminView; onUpdated: (view: TranscriptionAdminView) => void };

// The card for the models this server runs itself (W1 to W3). Empty until the local-models task fills it.
export function LocalModelsCard(props: Props) {
  void props;
  return <section aria-label="Models on this server" data-testid="local-models-card" />;
}
