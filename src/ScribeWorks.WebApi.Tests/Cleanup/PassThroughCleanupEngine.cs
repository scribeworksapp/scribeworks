using ScribeWorks.WebApi.Features.Cleanup.Engine;

namespace ScribeWorks.WebApi.Tests.Cleanup;

// The engine every test host runs unless its fixture sets WithRealCleanupEngine: it makes no model call and returns each
// segment unchanged, so scripted-model tests (which reply by call count) never see clean-up calls.
public sealed class PassThroughCleanupEngine : ICleanupEngine
{
    public Task<CleanupOutput> CleanAsync(CleanupInput input, IProgress<CleanupProgress> progress, CancellationToken cancellationToken)
    {
        progress.Report(new CleanupProgress(1, 1));
        var segments = input.Segments.Select(s => new CleanSegmentResult(s.Index, s.Text, false, false, [])).ToList();
        return Task.FromResult(new CleanupOutput(segments, [], 0, 0, 0, 0, input.Route.Primary, false));
    }
}
