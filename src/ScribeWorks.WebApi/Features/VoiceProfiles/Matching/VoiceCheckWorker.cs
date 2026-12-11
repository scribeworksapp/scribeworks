using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Live;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Matching;

// Takes the queued voice checks one at a time, each in a scope of its own and never on the upload request. A check that fails
// is logged by recording id and dropped, so the loop never stops.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed partial class VoiceCheckWorker(VoiceCheckQueue queue, IServiceScopeFactory scopes, ILogger<VoiceCheckWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await foreach (var recordingId in queue.Reader.ReadAllAsync(stoppingToken))
            {
                await CheckAsync(recordingId, stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // The host is stopping. A check still waiting is lost; the speakers keep the phone's suggestion.
        }
    }

    private async Task CheckAsync(Guid recordingId, CancellationToken ct)
    {
        try
        {
            using var scope = scopes.CreateScope();
            var matching = ActivatorUtilities.CreateInstance<OwnerVoiceMatching>(scope.ServiceProvider);
            if (await matching.CheckHintAgainstAudioAsync(recordingId, ct) is { } ownerId)
            {
                await scope.ServiceProvider.GetRequiredService<ILiveEvents>().ToPersonAsync(ownerId, new RecordingChanged(recordingId), ct);
            }
        }
        catch (Exception e) when (e is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            LogCheckFailed(e.GetType().Name, recordingId);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "The voice check failed ({ErrorType}) for recording {RecordingId}")]
    private partial void LogCheckFailed(string errorType, Guid recordingId);
}
