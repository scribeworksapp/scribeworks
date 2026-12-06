namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>One try of a delivery (H4). The response fields are null when the receiver never answered.</summary>
public record TryRowView(
    int Number,
    string TimeLabel,
    string HttpLabel,
    string DurationLabel,
    string Note,
    string? ResponseHeaders,
    string? ResponseBody);
