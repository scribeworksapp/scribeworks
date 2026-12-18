#pragma warning disable S1135 // The brief asks for plain TODO comments on temporary behaviour.
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Transcription.Contracts;

namespace ScribeWorks.WebApi.Features.Transcription.Admin.Cloud;

// TODO: S-admin-cloud replaces this with the stored cloud offers, the switch and the providers from Settings › AI. Until then it answers the golden.
[RegisterPerRequest(For = typeof(ICloudSpeechAdmin))]
public class CloudSpeechAdminStandIn : ICloudSpeechAdmin
{
    private static readonly Guid ProviderId = Guid.Parse("6f1d3c52-a8e4-4b0f-9a7d-2b6c1e5f4a30");

    public Task<IReadOnlyList<CloudModelRowView>> RowsAsync() => Task.FromResult<IReadOnlyList<CloudModelRowView>>(
        [new("cloud/6f1d3c52a8e44b0f9a7d2b6c1e5f4a30/openai/whisper-1", ProviderId, "OpenRouter", "openai/whisper-1", "Whisper", "99 languages", "$0.36 per hour", true, false)]);

    public Task<bool> AllowedAsync() => Task.FromResult(true);

    public Task<IReadOnlyList<SpeechProviderView>> ProvidersAsync() => Task.FromResult<IReadOnlyList<SpeechProviderView>>(
        [new(ProviderId, "OpenRouter", "OpenRouter", "openrouter.ai")]);

    public Task SetAllowedAsync(bool allowed) => Task.CompletedTask;

    public Task<IReadOnlyList<AvailableCloudModelView>> AvailableAsync(Guid providerId) => Task.FromResult<IReadOnlyList<AvailableCloudModelView>>(
    [
        new("openai/whisper-1", "Whisper", "99 languages", null, false),
        new("openai/gpt-4o-transcribe", "GPT-4o Transcribe", "99 languages", "$0.36 per hour", true),
    ]);

    public Task AddAsync(Guid providerId, string modelId) => Task.CompletedTask;

    public Task RemoveAsync(string modelRef) => Task.CompletedTask;
}
