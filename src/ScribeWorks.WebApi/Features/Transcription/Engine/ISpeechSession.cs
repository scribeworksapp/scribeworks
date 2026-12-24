namespace ScribeWorks.WebApi.Features.Transcription.Engine;

// One opened speech model, for one file. Dispose it to free the model (a local one holds its memory until then).
public interface ISpeechSession : IAsyncDisposable
{
    string EngineLabel { get; }

    // What the session has used so far.
    SpeechUsage Usage { get; }

    Task<PhraseText> TranscribeAsync(float[] samples16k, IReadOnlyList<string> languageCodes, CancellationToken cancellationToken);
}
