import type { WebhookEdit, WebhookSecret } from '../../api/webhooksTypes';

type Props = { view: WebhookEdit; onRotated: (secret: WebhookSecret) => void };

// TODO: replaced by the real W8 secret row, W9 rotate and S15 screen, keeping this file, export and props.
export function SecretPanel(props: Props) {
  void props;
  return <div data-testid="placeholder-SecretPanel">SecretPanel</div>;
}
