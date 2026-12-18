using System.Collections.Concurrent;
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Features.Transcription.Files;

// Downloads the admin asked for, which run in the background until they finish, fail, or the server stops.
[RegisterSingleton(For = typeof(IModelDownloads))]
public sealed partial class ModelDownloads(IModelCache cache, ILiveEvents live, IHostApplicationLifetime lifetime, ILogger<ModelDownloads> logger) : IModelDownloads
{
    private readonly ConcurrentDictionary<string, int> _running = new();

    public void Start(string modelId)
    {
        var model = SpeechModelCatalog.Find(modelId) ?? throw new ArgumentException($"There is no speech model {modelId}.", nameof(modelId));
        if (_running.TryAdd(modelId, 0))
        {
            _ = Task.Run(async () =>
            {
                await RunAsync(model);
                await NotifyAsync();
            });
        }
    }

    public int? Progress(string modelId) => _running.TryGetValue(modelId, out var percent) ? percent : null;

    // Only a download that still runs has a percent, and it never goes back (progress reports can arrive out of order).
    private void Advance(string modelId, int percent)
    {
        while (_running.TryGetValue(modelId, out var current) && percent > current && !_running.TryUpdate(modelId, percent, current))
        {
            // Another report got in between: look again.
        }
    }

    private async Task RunAsync(LocalSpeechModel model)
    {
        try
        {
            await cache.EnsureLocalAsync(model, new Progress<int>(percent => Advance(model.Id, percent)), lifetime.ApplicationStopping);
        }
        catch (OperationCanceledException) when (lifetime.ApplicationStopping.IsCancellationRequested)
        {
            // The server is stopping; the next download starts again from the files that were finished.
        }
        catch (Exception e)
        {
            LogFailed(e, model.Id);
        }
        finally
        {
            _running.TryRemove(model.Id, out _);
        }
    }

    // The cache tells admins when the files are there, but only now has the percent gone too: a page that read in between would go on
    // showing a download.
    private async Task NotifyAsync()
    {
        try
        {
            await live.ToAdminsAsync(new TranscriptionChanged());
        }
        catch (Exception e)
        {
            LogNotifyFailed(e);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not tell admins that a speech model download ended")]
    private partial void LogNotifyFailed(Exception e);

    [LoggerMessage(Level = LogLevel.Error, Message = "Downloading the speech model {ModelId} failed")]
    private partial void LogFailed(Exception e, string modelId);
}
