using ScribeWorks.WebApi.Features.Transcription.Engine;
using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Tests.Transcription.Run;

// Wraps the fake speech models and counts the sessions opened and disposed, so a test can see that every path closes its session.
internal sealed class CountingTranscribers(ISpeechTranscribers inner) : ISpeechTranscribers
{
    public int Opened { get; private set; }

    public int Disposed { get; private set; }

    public async Task<ISpeechSession> OpenAsync(SpeechModelRef model, CancellationToken cancellationToken)
    {
        var session = await inner.OpenAsync(model, cancellationToken);
        Opened++;
        return new Counted(session, this);
    }

    private sealed class Counted(ISpeechSession session, CountingTranscribers owner) : ISpeechSession
    {
        public string EngineLabel => session.EngineLabel;

        public SpeechUsage Usage => session.Usage;

        public Task<PhraseText> TranscribeAsync(float[] samples16k, IReadOnlyList<string> languageCodes, CancellationToken cancellationToken)
            => session.TranscribeAsync(samples16k, languageCodes, cancellationToken);

        public async ValueTask DisposeAsync()
        {
            owner.Disposed++;
            await session.DisposeAsync();
        }
    }
}
