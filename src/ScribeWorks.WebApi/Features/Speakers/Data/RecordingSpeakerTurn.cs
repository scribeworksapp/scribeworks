using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.Speakers.Data;

// One speaker turn the phone found, kept as it sent it (joined speaker numbers). Index is the turn's place in time order.
public class RecordingSpeakerTurn
{
    public Guid RecordingId { get; set; }

    public int Index { get; set; }

    public long StartMs { get; set; }

    public long EndMs { get; set; }

    // The joined speaker, the same 1-based number the lines use.
    public int Number { get; set; }
}
