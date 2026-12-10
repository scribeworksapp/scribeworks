using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Enrolment;

// Turns a Test it score into words. The score is never shown (D18); the bands are start values, calibrated later.
public static class TestBands
{
    public const double STRONG_AT = 0.60;

    public const double OK_AT = 0.45;

    public static TestResult Of(double score) => score switch
    {
        >= STRONG_AT => new TestResult("strong", "Strong match"),
        >= OK_AT => new TestResult("ok", "OK match"),
        _ => new TestResult("weak", "Weak match"),
    };
}
