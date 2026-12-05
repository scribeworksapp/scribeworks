namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// Runs the job queued on one recording: settings, Detect if needed, the engine, and the writes (state, parts, a new
// version). The worker calls it once per job.
public interface ISummaryJobRunner
{
    Task RunAsync(Guid recordingId, CancellationToken cancellationToken);
}
