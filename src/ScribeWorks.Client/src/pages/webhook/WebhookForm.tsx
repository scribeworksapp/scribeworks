import type { WebhookEdit, WebhookSecret } from '../../api/webhooksTypes';

type Props = {
  view: WebhookEdit;
  onSaved: (view: WebhookEdit) => void;
  onCreated: (secret: WebhookSecret) => void;
  onDeleted: () => void;
};

// TODO: replaced by the real W8 form, S13 and S17 screen, keeping this file, export and props.
export function WebhookForm(props: Props) {
  void props;
  return <div data-testid="placeholder-WebhookForm">WebhookForm</div>;
}
