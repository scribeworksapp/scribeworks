using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Enrolment;

// Checks one decoded passage part: speech length, level, clipping, noise and another voice.
public interface IEnrolmentAnalyser
{
    Task<ChunkAnalysis> AnalyseAsync(float[] samples16k, CancellationToken ct);
}

#pragma warning disable S1135 // the plan asks for a plain TODO on every stub
// TODO: measure the samples and find the speech and any other voice through the shared speaker engine.
#pragma warning restore S1135
[RegisterSingleton(For = typeof(IEnrolmentAnalyser))]
public sealed class EnrolmentAnalyser : IEnrolmentAnalyser
{
    public Task<ChunkAnalysis> AnalyseAsync(float[] samples16k, CancellationToken ct)
        => Task.FromResult(new ChunkAnalysis(9400, -20, 0, 20, false, null, null));
}
