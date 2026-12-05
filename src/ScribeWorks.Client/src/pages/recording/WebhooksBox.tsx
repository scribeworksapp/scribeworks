import type { RecordingWebhooks } from '../../api/webhooksTypes';

type Props = {
  recordingId: string;
  webhooks: RecordingWebhooks;
  onChange: (webhooks: RecordingWebhooks) => void;
};

// TODO: replaced by the real W13 recording webhooks box screen, keeping this file, export and props. Until then it is hidden, so the page keeps its look.
export function WebhooksBox(props: Props) {
  void props;
  return (
    <div data-testid="placeholder-WebhooksBox" className="sr-only">
      WebhooksBox
    </div>
  );
}
