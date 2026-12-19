using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Features.Transcription.Engine;
using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Features.Transcription.Usage;

// Writes the one LlmCall row of a finished server transcription (K8): audio time in place of tokens. A run on this server's own model
// has the fixed server provider id and is free; a cloud run has the provider's id and name and the cost its session reported.
// Names are copied onto the row, so a later rename or removal doesn't change history. No text is stored.
public interface ITranscriptionUsageLog
{
    Task RecordAsync(Guid recordingId, Guid ownerId, SpeechModelRef model, SpeechUsage usage, CancellationToken cancellationToken);
}

[RegisterSingleton(For = typeof(ITranscriptionUsageLog))]
public sealed class TranscriptionUsageLog(IServiceScopeFactory scopes, TimeProvider clock) : ITranscriptionUsageLog
{
    public const string SERVER_PROVIDER_NAME = "This server";

    public async Task RecordAsync(Guid recordingId, Guid ownerId, SpeechModelRef model, SpeechUsage usage, CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var (providerId, providerName, label, where) = await NamesAsync(db, model, cancellationToken);
        db.LlmCalls.Add(new LlmCall
        {
            Id = Guid.NewGuid(),
            RunId = Guid.NewGuid(),
            RecordingId = recordingId,
            Task = LlmTask.Transcription,
            Kind = LlmCallKind.Run,
            UserId = ownerId,
            ProviderId = providerId,
            ModelId = model.ModelId,
            ProviderName = providerName,
            ModelLabel = label,
            Where = where,
            InputTokens = 0,
            OutputTokens = 0,
            AudioMs = usage.AudioMs,
            CostUsd = where == ModelWhere.Local ? 0m : usage.CostUsd,
            CostSource = where == ModelWhere.Local ? CostSource.Free : usage.CostSource,
            At = clock.GetUtcNow(),
        });
        await db.SaveChangesAsync(cancellationToken);
    }

    private static async Task<(Guid ProviderId, string ProviderName, string Label, ModelWhere Where)> NamesAsync(AppDbContext db, SpeechModelRef model, CancellationToken ct)
    {
        if (model.ProviderId is not { } providerId)
        {
            return (TranscriptionUsage.SERVER_PROVIDER_ID, SERVER_PROVIDER_NAME, SpeechModelCatalog.Find(model.ModelId)?.Name ?? model.ModelId, ModelWhere.Local);
        }

        var provider = await db.LlmProviders.AsNoTracking().Where(p => p.Id == providerId).Select(p => p.Name).SingleOrDefaultAsync(ct);
        var offered = await db.SpeechModelOffers.AsNoTracking().Where(o => o.Ref == model.ToString()).Select(o => o.Label).SingleOrDefaultAsync(ct);
        return (providerId, provider ?? "Cloud provider", offered ?? model.ModelId, ModelWhere.Cloud);
    }
}
