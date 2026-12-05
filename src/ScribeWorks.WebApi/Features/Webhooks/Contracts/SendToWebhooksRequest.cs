namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>Body of PUT /api/recordings/{id}/webhooks (H5).</summary>
public record SendToWebhooksRequest(
    bool Send);
