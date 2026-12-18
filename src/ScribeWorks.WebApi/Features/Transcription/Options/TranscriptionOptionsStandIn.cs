#pragma warning disable S1135 // The brief asks for plain TODO comments on temporary behaviour.
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Transcription.Contracts;

namespace ScribeWorks.WebApi.Features.Transcription.Options;

// TODO: S-admin-cloud replaces this with the offers the admin stored, the cloud switch and the person's consents. Until then it answers the golden.
[RegisterPerRequest(For = typeof(ITranscriptionOptions))]
public class TranscriptionOptionsStandIn : ITranscriptionOptions
{
    public Task<TranscriptionOptionsView> ViewAsync() => Task.FromResult(new TranscriptionOptionsView(
        true,
        null,
        "scribe.example.test",
        "local/whisper-large-v3-turbo-int8",
        [
            new("local/whisper-large-v3-turbo-int8", "Whisper large-v3-turbo · int8", "server", null, null, "99 languages · runs on this server", ["en", "th", "de"], true, false, null),
            new("cloud/6f1d3c52a8e44b0f9a7d2b6c1e5f4a30/openai/whisper-1", "Whisper", "cloud", "OpenRouter", "openrouter.ai", "Sent to OpenRouter · 99 languages", ["en", "th", "de"], false, true, "https://openrouter.ai/privacy"),
        ]));

    public Task<TranscriptionOptionsView> ConsentAsync(Guid providerId) => ViewAsync();
}
