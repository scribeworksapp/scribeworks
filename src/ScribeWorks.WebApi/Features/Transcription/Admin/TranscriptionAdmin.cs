using System.Globalization;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Recordings.Blobs;
using ScribeWorks.WebApi.Features.Transcription.Admin.Cloud;
using ScribeWorks.WebApi.Features.Transcription.Contracts;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Features.Transcription.Files;
using ScribeWorks.WebApi.Features.Transcription.Memory;
using ScribeWorks.WebApi.Features.Transcription.Models;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Transcription.Admin;

// Settings › Transcription, the local side: the server switch, the models on this server, which models are offered and the
// default. The cloud rows and the cloud switch come from ICloudSpeechAdmin. Every download runs in the background; a request
// never waits for one.
[RegisterPerRequest(For = typeof(ITranscriptionAdmin))]
public class TranscriptionAdmin(
    AppDbContext db,
    TimeProvider clock,
    IModelCache cache,
    IModelDownloads downloads,
    IServerMemory memory,
    ICloudSpeechAdmin cloud,
    ILiveEvents live,
    IConfiguration configuration,
    ILogger<TranscriptionAdmin> logger) : ITranscriptionAdmin
{
    public const string NOT_DOWNLOADED = "not_downloaded";
    public const string TOO_BIG = "too_big";
    public const string MODEL_IN_USE = "model_in_use";
    public const string NOT_OFFERED = "not_offered";

    private const string NOT_ADDED = "That cloud speech model has not been added.";

    private const string CLOUD_NOTE = "Meeting audio is sent to the provider you add. Each person agrees once per provider.";

    private static readonly CultureInfo Culture = CultureInfo.InvariantCulture;

    public async Task<TranscriptionAdminView> PageAsync()
    {
        var settings = await db.ServerSettings.AsNoTracking().SingleAsync(s => s.Id == ServerSettings.ROW_ID);
        var offers = await db.SpeechModelOffers.AsNoTracking().Where(o => o.DeletedAt == null).ToListAsync();
        var limit = memory.LimitBytes();
        var rows = new List<LocalModelRowView>();
        foreach (var model in SpeechModelCatalog.All)
        {
            rows.Add(await RowAsync(model, offers.FirstOrDefault(o => o.Ref == SpeechModelRef.Local(model.Id).ToString()), limit));
        }

        var bucket = Bucket();
        var instances = await InstancesAsync();
        var defaultRef = offers.FirstOrDefault(o => o.IsDefault && o.Offered)?.Ref;
        var cloudAllowed = await cloud.AllowedAsync();

        // A hosted model counts only while hosted models are allowed; otherwise phones don't show it.
        var anyOffered = offers.Any(o => o.Offered && (!o.IsCloud || cloudAllowed));
        return new TranscriptionAdminView(
            settings.ServerTranscriptionEnabled,
            EnabledNote(settings.ServerTranscriptionEnabled, anyOffered),
            await StatsAsync(),
            rows,
            limit is { } bytes ? $"{SizeLabels.Limit(bytes)} on this server" : "Memory limit unknown",
            instances > 1 ? string.Create(Culture, $"{instances} instances") : null,
            bucket is null ? "This instance only" : $"S3 bucket {bucket}, under models/",
            StorageNote(bucket, instances),
            cloudAllowed,
            CLOUD_NOTE,
            await cloud.RowsAsync(),
            await cloud.ProvidersAsync(),
            defaultRef);
    }

    public async Task SetEnabledAsync(bool enabled)
    {
        var settings = await db.ServerSettings.SingleAsync(s => s.Id == ServerSettings.ROW_ID);
        if (settings.ServerTranscriptionEnabled != enabled)
        {
            settings.ServerTranscriptionEnabled = enabled;
            settings.ServerTranscriptionChangedAt = clock.GetUtcNow();
            await db.SaveChangesAsync();
            await TellAdminsAsync();
        }
    }

    public async Task StartDownloadAsync(string id)
    {
        var model = Find(id);
        if (await cache.PlaceAsync(model, CancellationToken.None) != ModelPlace.OnInstance)
        {
            downloads.Start(model.Id);
            await TellAdminsAsync();
        }
    }

    public async Task RemoveLocalAsync(string id)
    {
        var model = Find(id);

        // The files go only when the download has ended, and this request would wait for that.
        if (downloads.Progress(model.Id) != null || await cache.PlaceAsync(model, CancellationToken.None) == ModelPlace.Downloading)
        {
            throw new ConflictException(MODEL_IN_USE);
        }

        try
        {
            await cache.RemoveAsync(model, CancellationToken.None);
        }
        catch (ModelInUseException)
        {
            throw new ConflictException(MODEL_IN_USE);
        }

        await UnofferAsync(SpeechModelRef.Local(model.Id).ToString());
        await TellAdminsAsync();
    }

    public async Task OfferAsync(string modelRef, bool offered)
    {
        if (!SpeechModelRef.TryParse(modelRef, out var parsed))
        {
            throw new NotFoundException("There is no such speech model.");
        }

        var key = parsed.ToString();
        var known = await db.SpeechModelOffers.AnyAsync(o => o.Ref == key && o.DeletedAt == null);
        if (parsed.IsCloud && !known)
        {
            throw new NotFoundException(NOT_ADDED);
        }

        var local = parsed.IsCloud ? null : Find(parsed.ModelId);
        if (!offered)
        {
            if (await UnofferAsync(key))
            {
                await TellAdminsAsync();
            }

            return;
        }

        if (local is not null)
        {
            await EnsureRunnableAsync(local);
        }

        if (local is not null && !known ? await InsertOfferedAsync(local, key) : await OfferRowAsync(key))
        {
            await TellAdminsAsync();
        }
    }

    // Written in one statement, whatever this request read before: a cloud model another admin removed meanwhile stays removed.
    private async Task<bool> OfferRowAsync(string key)
    {
        var row = db.SpeechModelOffers.Where(o => o.Ref == key && o.DeletedAt == null);
        var changed = await row.Where(o => !o.Offered).ExecuteUpdateAsync(set => set.SetProperty(o => o.Offered, true)) > 0;
        return changed || await row.AnyAsync() ? changed : throw new NotFoundException(NOT_ADDED);
    }

    private async Task<bool> InsertOfferedAsync(LocalSpeechModel model, string key)
    {
        db.SpeechModelOffers.Add(new SpeechModelOffer
        {
            Ref = key,
            IsCloud = false,
            ModelId = model.Id,
            Label = model.Name,
            Offered = true,
            AddedAt = clock.GetUtcNow(),
        });
        try
        {
            await db.SaveChangesAsync();
            return true;
        }
        catch (DbUpdateException exception) when (exception.IsUniqueViolation())
        {
            // Another admin offered this model for the first time at the same moment, so it is offered.
            db.ChangeTracker.Clear();
            return false;
        }
    }

    public async Task SetDefaultAsync(string modelRef)
    {
        if (!SpeechModelRef.TryParse(modelRef, out var parsed))
        {
            throw new NotFoundException("There is no such speech model.");
        }

        var key = parsed.ToString();
        var target = await db.SpeechModelOffers.SingleOrDefaultAsync(o => o.Ref == key && o.DeletedAt == null) ?? throw new ConflictException(NOT_OFFERED);
        if (!target.Offered)
        {
            throw new ConflictException(NOT_OFFERED);
        }

        // One statement over every row: when two admins pick a default at once, the last one wins and there is still one default.
        await db.SpeechModelOffers.ExecuteUpdateAsync(set => set.SetProperty(o => o.IsDefault, o => o.Ref == key && o.Offered && o.DeletedAt == null));
        await TellAdminsAsync();
    }

    // Written in one statement, whatever this request read before: a model another admin made the default meanwhile loses that too.
    private async Task<bool> UnofferAsync(string key)
        => await db.SpeechModelOffers.Where(o => o.Ref == key && (o.Offered || o.IsDefault))
            .ExecuteUpdateAsync(set => set.SetProperty(o => o.Offered, false).SetProperty(o => o.IsDefault, false)) > 0;

    // Offering needs the files on this instance or in the bucket, and a server with enough memory.
    private async Task EnsureRunnableAsync(LocalSpeechModel model)
    {
        var limit = memory.LimitBytes();
        if (IsGreyed(model, limit))
        {
            throw new ConflictException(TOO_BIG);
        }

        var place = await cache.PlaceAsync(model, CancellationToken.None);
        if (place is not (ModelPlace.OnInstance or ModelPlace.InBucket))
        {
            throw new ConflictException(NOT_DOWNLOADED);
        }
    }

    private async Task<LocalModelRowView> RowAsync(LocalSpeechModel model, SpeechModelOffer? offer, long? limit)
    {
        var progress = downloads.Progress(model.Id);
        var place = await cache.PlaceAsync(model, CancellationToken.None);
        var downloading = progress != null || place == ModelPlace.Downloading;
        var greyed = IsGreyed(model, limit);
        return new LocalModelRowView(
            SpeechModelRef.Local(model.Id).ToString(),
            model.Id,
            model.Name,
            model.LanguagesLabel,
            SizeLabels.Size(model.SizeBytes),
            SizeLabels.Memory(model.MinMemoryBytes),
            downloading ? "downloading" : place switch
            {
                ModelPlace.OnInstance => "on_instance",
                ModelPlace.InBucket => "in_bucket",
                _ => "not_downloaded",
            },
            downloading ? progress ?? 0 : null,
            offer?.Offered ?? false,
            offer is { Offered: true, IsDefault: true },
            !greyed && !downloading,
            greyed ? $"Needs {SizeLabels.Memory(model.MinMemoryBytes)} of memory; this server has {SizeLabels.Limit(limit!.Value)}" : null);
    }

    private async Task<TranscriptionStatsView> StatsAsync()
    {
        var states = await db.Recordings.AsNoTracking()
            .Where(r => r.DeletedAt == null && (r.TranscribeState == TranscribeState.Running || r.TranscribeState == TranscribeState.Queued || r.TranscribeState == TranscribeState.Failed))
            .GroupBy(r => r.TranscribeState)
            .Select(g => new { State = g.Key, Count = g.Count() })
            .ToListAsync();
        int Of(TranscribeState state) => states.FirstOrDefault(s => s.State == state)?.Count ?? 0;

        var since = clock.GetUtcNow().AddDays(-7);
        var calls = await db.LlmCalls.AsNoTracking()
            .Where(c => c.Task == LlmTask.Transcription && c.At >= since)
            .Select(c => new RunAudio(c.RecordingId ?? c.RunId, c.AudioMs ?? 0))
            .ToListAsync();
        var runMs = await db.TranscriptionRuns.AsNoTracking()
            .Where(t => t.Source == TranscriptionRunSource.Server && t.CreatedAt >= since)
            .SumAsync(t => t.TranscribingMs ?? 0);
        return new TranscriptionStatsView(Of(TranscribeState.Running), Of(TranscribeState.Queued), LastWeek(calls, runMs), Of(TranscribeState.Failed));
    }

    // "46 recordings, on average 7× faster than they are long": the audio time of the runs against the time they took.
    private static string? LastWeek(List<RunAudio> calls, long runMs)
    {
        var recordings = calls.Select(c => c.RecordingId).Distinct().Count();
        if (recordings == 0)
        {
            return null;
        }

        var count = string.Create(Culture, $"{recordings} {(recordings == 1 ? "recording" : "recordings")}");
        var audioMs = calls.Sum(c => c.AudioMs);
        if (runMs <= 0 || audioMs <= 0)
        {
            return count;
        }

        var speed = (double)audioMs / runMs;
        return speed >= 1
            ? string.Create(Culture, $"{count}, on average {speed:0.#}× faster than they are long")
            : string.Create(Culture, $"{count}, on average {1 / speed:0.#}× slower than they are long");
    }

    // The instances that transcribed something in the last day. Each renews its lease while it runs and the claim stays when it is done,
    // so the lease end is when it was last seen.
    private async Task<int> InstancesAsync()
    {
        var since = clock.GetUtcNow().AddDays(-1);
        return await db.Recordings.AsNoTracking()
            .Where(r => r.TranscribeClaimedBy != null && r.TranscribeLeaseUntil >= since)
            .Select(r => r.TranscribeClaimedBy)
            .Distinct()
            .CountAsync();
    }

    private string? Bucket()
    {
        var connection = configuration[S3BlobConnection.SETTING];
        return string.IsNullOrWhiteSpace(connection) ? null : S3BlobConnection.Parse(connection).Bucket;
    }

    private static string StorageNote(string? bucket, int instances)
    {
        if (bucket is not null)
        {
            return "Downloaded models go to the bucket, so the other instances copy them from there.";
        }

        return instances > 1
            ? "Each instance keeps its own models. Add an S3 connection to share them between instances."
            : "With one instance that's all you need. Add an S3 connection to share models between instances.";
    }

    private static string EnabledNote(bool enabled, bool anyOffered)
    {
        if (!enabled)
        {
            return "Off. Phones show no server transcription choice.";
        }

        return anyOffered ? "On. People turn it on for themselves on their phone." : "On, but no model is offered yet, so phones show nothing.";
    }

    private static bool IsGreyed(LocalSpeechModel model, long? limit) => limit is { } bytes && model.MinMemoryBytes > bytes;

    private static LocalSpeechModel Find(string id) => SpeechModelCatalog.Find(id) ?? throw new NotFoundException($"There is no speech model {id}.");

    // The change is saved by now, so a live message that can't be sent must not fail the request. Open pages read it on their next load.
    private async Task TellAdminsAsync()
    {
        try
        {
            await live.ToAdminsAsync(new TranscriptionChanged());
        }
        catch (Exception exception)
        {
            logger.LogWarning(exception, "Could not tell the open admin pages that the transcription settings changed");
        }
    }

    private sealed record RunAudio(Guid RecordingId, long AudioMs);
}
