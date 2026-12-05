using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Events;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// The six event types, in the order the picker lists them (contract H0). The three whose feature isn't built yet are listed
// but can't be picked (decision D15).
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
        Available(EventTypes.TRANSCRIPT_READY, "A transcript is ready to read, straight after the recording is uploaded."),
        Later(EventTypes.CLEANUP_READY, "The cleaned-up transcript is ready.", "It arrives with the clean-up feature."),
        Later(EventTypes.SUMMARY_READY, "A summary was written, or written again.", "It arrives with the summaries feature."),
        Later(EventTypes.SPEAKERS_NAMED, "Someone named or renamed a speaker.", "It arrives with the speakers feature."),
        Available(EventTypes.RECORDING_DELETED, "A recording was deleted. Sent with IDs only, never content."),
    ];

    private static EventInfo Available(string type, string description) => new(type, description, true, null, null);

    private static EventInfo Later(string type, string description, string hint) => new(type, description, false, OFF_LABEL, hint);
}
