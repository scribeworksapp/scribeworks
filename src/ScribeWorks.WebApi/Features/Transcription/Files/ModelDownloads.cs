using System.Collections.Concurrent;
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Features.Transcription.Files;

// Downloads the admin asked for, which run in the background until they finish, fail, or the server stops.
[RegisterSingleton(For = typeof(IModelDownloads))]
public sealed partial class ModelDownloads(IModelCache cache, IHostApplicationLifetime lifetime, ILogger<ModelDownloads> logger) : IModelDownloads
{
    private readonly ConcurrentDictionary<string, int> _running = new();

    public void Start(string modelId)
    {
        var model = SpeechModelCatalog.Find(modelId) ?? throw new ArgumentException($"There is no speech model {modelId}.", nameof(modelId));
        if (_running.TryAdd(modelId, 0))
        {
            _ = Task.Run(() => RunAsync(model));
        }
    }

    public int? Progress(string modelId) => _running.TryGetValue(modelId, out var percent) ? percent : null;

    private async Task RunAsync(LocalSpeechModel model)
    {
        try
        {
            await cache.EnsureLocalAsync(model, new Progress<int>(percent => _running[model.Id] = percent), lifetime.ApplicationStopping);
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

    [LoggerMessage(Level = LogLevel.Error, Message = "Downloading the speech model {ModelId} failed")]
    private partial void LogFailed(Exception e, string modelId);
}
