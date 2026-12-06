using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Cleanup.Engine;

#pragma warning disable S1135 // The TODO marks temporary behaviour, as the brief asks.
// TODO: replaced by the real engine that calls the AI model. Until then every segment comes back unchanged.
#pragma warning restore S1135
[RegisterSingleton(For = typeof(ICleanupEngine))]
public sealed class StubCleanupEngine : ICleanupEngine
{
    public Task<CleanupOutput> CleanAsync(CleanupInput input, IProgress<CleanupProgress> progress, CancellationToken cancellationToken)
    {
        progress.Report(new CleanupProgress(1, 1));
        var segments = input.Segments.Select(s => new CleanSegmentResult(s.Index, s.Text, false, false, [])).ToList();
        return Task.FromResult(new CleanupOutput(segments, [], 0, 0, 0, 0));
    }
}
