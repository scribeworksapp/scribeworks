import { fireEvent, render, screen } from '@testing-library/react-native';
import { ToastProvider } from '../../theme/Toast';
import { SendToWebhooksRow, sendToWebhooksHint } from './SendToWebhooksRow';

describe('send to webhooks row', () => {
  it('send to webhooks row: the hint follows the switch and the counts', () => {
    const counts = { mineOn: 2, serverCount: 1 };
    expect(sendToWebhooksHint(true, counts)).toBe(
      "Your webhooks and the server's get this recording",
    );
    expect(sendToWebhooksHint(false, counts)).toBe(
      'Off: nothing about this recording goes to your 2 webhooks or the 1 server webhook',
    );
    expect(sendToWebhooksHint(false, null)).toBe(
      'Off: nothing about this recording goes to any webhook',
    );
  });

  it('send to webhooks row: flipping the switch reports the new value', async () => {
    const onChange = jest.fn(async () => undefined);
    await render(
      <ToastProvider>
        <SendToWebhooksRow value summary={null} error={null} onChange={onChange} />
      </ToastProvider>,
    );
    await fireEvent.press(screen.getByLabelText('Send to webhooks'));
    expect(onChange).toHaveBeenCalledWith(false);
  });
});
