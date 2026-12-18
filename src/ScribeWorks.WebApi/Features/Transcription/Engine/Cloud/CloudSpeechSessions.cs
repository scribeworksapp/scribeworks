using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Features.Transcription.Engine.Cloud;

// Opens a cloud speech model on the provider in the reference. What can change between queueing a recording and running it is
// checked here: the server's cloud switch, the provider and the admin's offer. Whoever is gone ends in
// SpeechModelUnavailableException; there is never another provider or model instead. Whether the person agreed to that provider
// was checked when the recording was queued.
[RegisterSingleton(For = typeof(ICloudSpeechSessions))]
public sealed class CloudSpeechSessions(IServiceScopeFactory scopes, IProviderStore providers, IHttpClientFactory clients, TimeProvider clock, ILogger<CloudSpeechSessions> logger)
    : ICloudSpeechSessions
{
    public async Task<ISpeechSession> OpenAsync(SpeechModelRef model, CancellationToken cancellationToken)
    {
        if (model.ProviderId is not { } providerId)
        {
            throw new SpeechModelUnavailableException($"{model} is not a cloud speech model.");
        }

        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var allowed = await db.ServerSettings.AsNoTracking().Where(s => s.Id == ServerSettings.ROW_ID).Select(s => s.CloudSpeechAllowed).SingleOrDefaultAsync(cancellationToken);
        if (!allowed)
        {
            throw new SpeechModelUnavailableException("Cloud speech models are turned off on this server.");
        }

        var provider = await providers.GetAsync(providerId, cancellationToken)
            ?? throw new SpeechModelUnavailableException("The provider of this speech model has been removed.");
        var baseUrl = ProviderUrls.Clean(provider.BaseUrl)
            ?? throw new SpeechModelUnavailableException($"The provider {provider.Name} has no usable address.");

        var reference = model.ToString();
        var offered = await db.SpeechModelOffers.AsNoTracking().AnyAsync(o => o.Ref == reference && o.IsCloud && o.Offered && o.DeletedAt == null, cancellationToken);
        if (!offered)
        {
            throw new SpeechModelUnavailableException("This speech model is no longer offered.");
        }

        var isOpenRouter = provider.Kind == ProviderKind.OpenRouter;
        // No settings row yet means the privacy switch is still at its default, on.
        var deny = isOpenRouter
            && (await db.LlmSettings.AsNoTracking().Where(r => r.Id == LlmSettingsRow.SINGLE_ID).Select(r => (bool?)r.DenyDataCollection).SingleOrDefaultAsync(cancellationToken) ?? true);

        var endpoint = new CloudSpeechEndpoint(
            $"{ProviderUrls.OpenAiBase(baseUrl)}/audio/transcriptions", new Uri(baseUrl).Host, provider.ApiKey, model.ModelId, provider.Name, isOpenRouter, deny);
        return new CloudSpeechSession(endpoint, clients, clock, logger);
    }
}
