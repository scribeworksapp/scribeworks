namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>The webhooks box of a recording (H5): the new last field of the recording page, and the reply of PUT /api/recordings/{id}/webhooks.</summary>
public record RecordingWebhooksView(
    bool SendToWebhooks,
    IReadOnlyList<RecordingWebhookRowView> Rows);
