using ScribeWorks.WebApi.Features.VoiceProfiles;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Contracts;

public class ChunkReasonsTests
{
    [TestCase("too_quiet", "Too quiet — move closer")]
    [TestCase("too_loud", "Too loud — move back a little")]
    [TestCase("too_noisy", "Too noisy — find a quieter place")]
    [TestCase("clipped", "Distorted — move a little further from the microphone")]
    [TestCase("another_voice", "We heard another voice")]
    [TestCase("too_short", "Too little speech — keep reading")]
    [TestCase("not_alike", "That part doesn't sound like the rest — read it again")]
    [TestCase(null, null)]
    public void LabelOf_ShouldGiveV2sWords(string? code, string? label)
    {
        ChunkReasons.LabelOf(code).ShouldBe(label);
    }
}
