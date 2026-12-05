namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>One row of the delivery log (H4).</summary>
public record DeliveryRowView(
    string Id,
    string TimeLabel,
    string Event,
    string RecordingTitle,
    string HttpLabel,
    string DurationLabel,
    string TriesLabel,
    StatusView Status,
    bool CanRedeliver);
