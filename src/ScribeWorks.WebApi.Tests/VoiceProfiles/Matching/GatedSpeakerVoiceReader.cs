using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Matching;

// The voice reader with one thing done after it has read: a test changes the recording while the audio is being read.
public sealed class GatedSpeakerVoiceReader(ISpeakerVoiceReader inner) : ISpeakerVoiceReader
{
    private Func<Task>? _afterRead;
    private string? _failingKey;

    // Runs once, after the next read, before its voices are returned.
    public void AfterNextRead(Func<Task> change) => Interlocked.Exchange(ref _afterRead, change);

    // Every later read of this recording's audio fails, so a test can tell what an earlier read did from what a later one would undo.
    public void FailReadsOf(string audioBlobKey) => _failingKey = audioBlobKey;

    public async Task<IReadOnlyDictionary<int, ClusterVoice>> VoicesAsync(
        string audioBlobKey, IReadOnlyDictionary<int, IReadOnlyList<SpeakerTurn>> turnsBySpeaker, CancellationToken ct)
    {
        if (_failingKey == audioBlobKey)
        {
            throw new InvalidOperationException("The voice reader failed.");
        }

        var voices = await inner.VoicesAsync(audioBlobKey, turnsBySpeaker, ct);
        if (Interlocked.Exchange(ref _afterRead, null) is { } change)
        {
            await change();
        }

        return voices;
    }
}
