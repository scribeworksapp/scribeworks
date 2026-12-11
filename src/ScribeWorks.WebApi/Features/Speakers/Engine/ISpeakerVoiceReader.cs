namespace ScribeWorks.WebApi.Features.Speakers.Engine;

// Reads each speaker's voice from a stored recording, by the speaker's stored turns. It takes the audio blob key and finds the
// local file itself, so no caller outside the engine folder needs the blob store. Voices live in memory for one call.
public interface ISpeakerVoiceReader
{
    // Keyed by the same speaker number as turnsBySpeaker. A speaker with no turn long enough to embed has no voice.
    Task<IReadOnlyDictionary<int, ClusterVoice>> VoicesAsync(
        string audioBlobKey, IReadOnlyDictionary<int, IReadOnlyList<SpeakerTurn>> turnsBySpeaker, CancellationToken ct);
}
