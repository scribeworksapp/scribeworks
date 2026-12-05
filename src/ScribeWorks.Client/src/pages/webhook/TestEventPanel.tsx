import type { WebhookEdit } from '../../api/webhooksTypes';

type Props = { view: WebhookEdit };

// TODO: replaced by the real W8 right column and S16 screen, keeping this file, export and props.
export function TestEventPanel(props: Props) {
  void props;
  return <div data-testid="placeholder-TestEventPanel">TestEventPanel</div>;
}
