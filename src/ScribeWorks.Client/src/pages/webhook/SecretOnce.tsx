import type { WebhookSecret } from '../../api/webhooksTypes';

type Props = { secret: WebhookSecret; title: string; onDone: () => void };

// TODO: replaced by the real W9 secret screen, keeping this file, export and props.
export function SecretOnce(props: Props) {
  void props;
  return <div data-testid="placeholder-SecretOnce">SecretOnce</div>;
}
