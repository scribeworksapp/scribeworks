type Props = { webhookId: string; recordingId: string | null };

// TODO: replaced by the real W10, S9 and S14 delivery log, keeping this file, export and props. The data attributes
// only show which props the page passed; the real screen asks for the log instead.
export function DeliveryLog({ webhookId, recordingId }: Props) {
  return (
    <div
      data-testid="placeholder-DeliveryLog"
      data-webhook-id={webhookId}
      data-recording-id={recordingId ?? ''}
    >
      DeliveryLog
    </div>
  );
}
