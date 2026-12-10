using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Enrolment;

// Checks one decoded passage part: speech length, level, clipping, noise and another voice.
public interface IEnrolmentAnalyser
{
    Task<ChunkAnalysis> AnalyseAsync(float[] samples16k, CancellationToken ct);
}

// Stub: measure the samples and find the speech and any other voice through the shared speaker engine.
[RegisterSingleton(For = typeof(IEnrolmentAnalyser))]
public sealed class EnrolmentAnalyser : IEnrolmentAnalyser
{
    private const int PRINT_DIM = 192;

    public Task<ChunkAnalysis> AnalyseAsync(float[] samples16k, CancellationToken ct)
        => Task.FromResult(new ChunkAnalysis(9400, -20, 0, 20, false, null, UnitVector()));

    private static float[] UnitVector()
    {
        var print = new float[PRINT_DIM];
        print[0] = 1f;
        return print;
    }
}
