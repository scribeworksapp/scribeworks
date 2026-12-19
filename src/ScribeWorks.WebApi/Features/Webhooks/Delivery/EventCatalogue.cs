using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Events;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// The six event types, in the order the picker lists them (contract H0). All six can be picked. EventInfo still carries
// Available, OffLabel and OffHint for a type added later whose feature isn't built yet (decision D15).
public interface IEventCatalogue
{
    IReadOnlyList<EventInfo> All { get; }
}

[RegisterSingleton(For = typeof(IEventCatalogue))]
public sealed class EventCatalogue : IEventCatalogue
{
    public const string OFF_LABEL = "Not on this server yet";

    public IReadOnlyList<EventInfo> All { get; } =
    [
        Available(EventTypes.RECORDING_UPLOADED, "A recording reached the server. Its audio follows if the phone uploads it."),
        Available(EventTypes.TRANSCRIPT_READY, "A transcript is ready to read, straight after the recording is uploaded, or when the server has transcribed it."),
        Available(EventTypes.CLEANUP_READY, "The cleaned-up transcript is ready."),
        Available(EventTypes.SUMMARY_READY, "A summary was written, or written again."),
        Available(EventTypes.SPEAKERS_NAMED, "Someone named or renamed a speaker."),
        Available(EventTypes.RECORDING_DELETED, "A recording was deleted. Sent with IDs only, never content."),
    ];

    private static EventInfo Available(string type, string description) => new(type, description, true, null, null);
}
