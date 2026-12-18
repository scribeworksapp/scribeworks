using System.Collections.Concurrent;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Features.Transcription.Files;

// The model files of a cluster. A model is on this instance's disk, or in the bucket the instances share, or nowhere; asking for it
// on this instance takes it from the first place that has it. Hugging Face is the last place, and what comes from there goes up to
// the bucket so no other instance has to fetch it again.
[RegisterSingleton(For = typeof(IModelCache))]
public sealed partial class ModelCache(
    IHttpClientFactory httpClients,
    IModelBucketSource buckets,
    IServiceScopeFactory scopes,
    ILiveEvents live,
    TimeProvider clock,
    ILogger<ModelCache> logger) : IModelCache
{
    public const string HTTP_CLIENT_NAME = "speech-models";

    // The admin page hears about a download at every step of this many percent.
    private const int LIVE_STEP_PERCENT = 5;

    // One download per model in this process; the lock file in the models folder covers other processes.
    private readonly ConcurrentDictionary<string, SemaphoreSlim> _gates = new();
    private readonly ConcurrentDictionary<string, bool> _downloading = new();

    public async Task<ModelPlace> PlaceAsync(LocalSpeechModel model, CancellationToken cancellationToken)
    {
        if (_downloading.ContainsKey(model.Id))
        {
            return ModelPlace.Downloading;
        }

        if (SpeechModelFolder.HasAllFiles(model))
        {
            return ModelPlace.OnInstance;
        }

        if (buckets.Bucket is { } bucket)
        {
            foreach (var file in model.Files)
            {
                if (!await bucket.ExistsAsync(model.Id, file.Name, cancellationToken))
                {
                    return ModelPlace.NotDownloaded;
                }
            }

            return ModelPlace.InBucket;
        }

        return ModelPlace.NotDownloaded;
    }

    public async Task<string> EnsureLocalAsync(LocalSpeechModel model, IProgress<int>? progress, CancellationToken cancellationToken)
    {
        var folder = SpeechModelFolder.Of(model);

        // Also when the files are there: a removal that is under way would delete them after this had looked.
        var gate = Gate(model);
        await gate.WaitAsync(cancellationToken);
        try
        {
            if (!SpeechModelFolder.HasAllFiles(model))
            {
                await DownloadAsync(model, progress, cancellationToken);
            }

            progress?.Report(100);
            return folder;
        }
        finally
        {
            gate.Release();
        }
    }

    public async Task RemoveAsync(LocalSpeechModel model, CancellationToken cancellationToken)
    {
        if (await IsRunningAsync(model, cancellationToken))
        {
            throw new ModelInUseException(model.Id);
        }

        var gate = Gate(model);
        await gate.WaitAsync(cancellationToken);
        try
        {
            await using var folderLock = await ModelFolderLock.AcquireAsync(LockPath(model), clock, cancellationToken);

            // A recording may have started on the model while this waited for a download to end.
            if (await IsRunningAsync(model, cancellationToken))
            {
                throw new ModelInUseException(model.Id);
            }

            var folder = SpeechModelFolder.Of(model);
            if (Directory.Exists(folder))
            {
                Directory.Delete(folder, recursive: true);
            }

            if (buckets.Bucket is { } bucket)
            {
                foreach (var file in model.Files)
                {
                    await bucket.DeleteAsync(model.Id, file.Name, cancellationToken);
                }
            }
        }
        finally
        {
            gate.Release();
        }

        await NotifyAsync();
    }

    private async Task DownloadAsync(LocalSpeechModel model, IProgress<int>? progress, CancellationToken cancellationToken)
    {
        await using var folderLock = await ModelFolderLock.AcquireAsync(LockPath(model), clock, cancellationToken);

        // Another process may have finished the model while this one waited for the lock file.
        if (SpeechModelFolder.HasAllFiles(model))
        {
            return;
        }

        RemoveLeftovers(model);
        var lastStep = -1;
        var run = new ModelDownloadRun(model, buckets.Bucket, OpenHuggingFace, async percent =>
        {
            progress?.Report(percent);

            // Not at 100: the place still reads as downloading then, and the end is told below.
            if (percent < 100 && percent / LIVE_STEP_PERCENT > lastStep)
            {
                lastStep = percent / LIVE_STEP_PERCENT;
                await NotifyAsync();
            }
        }, e => LogUploadFailed(e, model.Id), clock);

        _downloading[model.Id] = true;
        try
        {
            await run.RunAsync(cancellationToken);
        }
        finally
        {
            _downloading.TryRemove(model.Id, out _);
            await NotifyAsync();
        }
    }

    // A download of several gigabytes must not hit the client's default timeout.
    private HttpClient OpenHuggingFace()
    {
        var http = httpClients.CreateClient(HTTP_CLIENT_NAME);
        http.Timeout = Timeout.InfiniteTimeSpan;
        return http;
    }

    // Temporary files that a stopped run left behind. Nothing else writes in the folder while the lock file is held.
    private static void RemoveLeftovers(LocalSpeechModel model)
    {
        var folder = SpeechModelFolder.Of(model);
        if (!Directory.Exists(folder))
        {
            return;
        }

        foreach (var leftover in Directory.EnumerateFiles(folder, "*" + ModelDownloadRun.PART_SUFFIX))
        {
            File.Delete(leftover);
        }
    }

    private async Task<bool> IsRunningAsync(LocalSpeechModel model, CancellationToken cancellationToken)
    {
        var modelRef = SpeechModelRef.Local(model.Id).ToString();
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Recordings.AnyAsync(r => r.TranscribeState == TranscribeState.Running && r.TranscribeModel == modelRef, cancellationToken);
    }

    private SemaphoreSlim Gate(LocalSpeechModel model) => _gates.GetOrAdd(model.Id, _ => new SemaphoreSlim(1, 1));

    private static string LockPath(LocalSpeechModel model) => Path.Combine(SpeechModelFolder.Root, model.Id + ".lock");

    private async Task NotifyAsync()
    {
        try
        {
            await live.ToAdminsAsync(new TranscriptionChanged());
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogNotifyFailed(e);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not tell admins about a speech model change")]
    private partial void LogNotifyFailed(Exception e);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not put a file of the speech model {ModelId} in the bucket; this instance keeps its copy")]
    private partial void LogUploadFailed(Exception e, string modelId);
}
