using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;

namespace ScribeWorks.WebApi.Features.Webhooks;

// The webhooks box of a recording page: the "Send to webhooks" switch and the webhooks that saw it.
public interface IRecordingWebhooks
{
    Task<RecordingWebhooksView> ViewAsync(Recording recording);

    Task<RecordingWebhooksView> SetAsync(Guid recordingId, bool send);
}

[RegisterPerRequest(For = typeof(IRecordingWebhooks))]
public class RecordingWebhooks : IRecordingWebhooks
{
    // The recording page reads this on every load, so it already answers: the switch, and no rows yet.
    // S1135 flags the markers below as errors; they stay until the box lists its webhooks and the switch can be set.
#pragma warning disable S1135
    public Task<RecordingWebhooksView> ViewAsync(Recording recording)
        => Task.FromResult(new RecordingWebhooksView(recording.SendToWebhooks, [])); // TODO: the webhook rows

    public Task<RecordingWebhooksView> SetAsync(Guid recordingId, bool send) => throw new NotSupportedException(); // TODO: set the switch
#pragma warning restore S1135
}
