using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Events;

namespace ScribeWorks.WebApi.Features.Live;

// Turns the bus's recording events into live events for the recording's owner (contract L1): a transcript that
// arrives is recordingChanged (the first audio is sent by RecordingService, and recording.uploaded rides with the transcript), a delete is recordingDeleted, and every other type is ignored. The recording's webhook
// opt-out is for webhooks only, so it is not read here. A send that throws is logged by the dispatcher, which still hands
// the event to every other outlet.
[RegisterPerRequest(For = typeof(IEventOutlet))]
public sealed class LiveOutlet(ILiveEvents live) : IEventOutlet
{
    public string Name => "live";

    public Task HandleAsync(RecordingEvent e, CancellationToken ct) => e.Type switch
    {
        EventTypes.TRANSCRIPT_READY => live.ToPersonAsync(e.OwnerId, new RecordingChanged(e.RecordingId), ct),
        EventTypes.RECORDING_DELETED => live.ToPersonAsync(e.OwnerId, new RecordingDeleted(e.RecordingId), ct),
        _ => Task.CompletedTask,
    };
}
