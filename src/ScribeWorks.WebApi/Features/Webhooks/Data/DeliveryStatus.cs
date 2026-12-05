namespace ScribeWorks.WebApi.Features.Webhooks.Data;

// Where a delivery stands. Stored by name.
public enum DeliveryStatus
{
    Sending,
    Delivered,
    Retrying,
    Failed,
    Skipped,
}
