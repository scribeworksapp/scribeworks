using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Matching;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Matching;

// The pure rule: who the owner is among the speakers, from their voices and nobody else's.
[TestFixture]
public class OwnerMatcherTests
{
    private static readonly float[] Owner = FakeVoiceEmbedder.PrintOf(5);

    // A print whose cosine with the owner's is exactly this.
#pragma warning disable AG0018 // a print is a float[] by contract
    public static float[] Alike(double cosine)
    {
        var print = new float[FakeVoiceEmbedder.DIM];
        print[5] = (float)cosine;
        print[6] = (float)Math.Sqrt(1 - (cosine * cosine));
        return print;
    }
#pragma warning restore AG0018

    private static ClusterVoice Voice(double cosine, int speechMs = 6000) => new(Alike(cosine), speechMs);

    [Test]
    public void Decide_WhenClearWinner_ShouldBeMatched()
    {
        var voices = new Dictionary<int, ClusterVoice> { [1] = Voice(0.10), [2] = Voice(0.80), [3] = Voice(0.30) };

        var decision = OwnerMatcher.Decide(voices, Owner);

        decision.Number.ShouldBe(2);
        decision.Kind.ShouldBe(VoiceMatch.Matched);
        decision.Score.ShouldNotBeNull().ShouldBe(0.80, 1e-6);
    }

    [Test]
    public void Decide_WhenMarginUnder010_ShouldBeSuggested()
    {
        var voices = new Dictionary<int, ClusterVoice> { [1] = Voice(0.62), [2] = Voice(0.55) };

        var decision = OwnerMatcher.Decide(voices, Owner);

        decision.Number.ShouldBe(1);
        decision.Kind.ShouldBe(VoiceMatch.Suggested);
    }

    [Test]
    public void Decide_WhenBest035To050_ShouldBeSuggested()
    {
        var voices = new Dictionary<int, ClusterVoice> { [1] = Voice(0.10), [2] = Voice(0.42) };

        var decision = OwnerMatcher.Decide(voices, Owner);

        decision.Number.ShouldBe(2);
        decision.Kind.ShouldBe(VoiceMatch.Suggested);
    }

    [Test]
    public void Decide_WhenUnder035_ShouldBeNone()
    {
        var voices = new Dictionary<int, ClusterVoice> { [1] = Voice(0.10), [2] = Voice(0.34) };

        var decision = OwnerMatcher.Decide(voices, Owner);

        decision.ShouldBe(new OwnerDecision(null, VoiceMatch.None, null));
    }

    [Test]
    public void Decide_WhenBestUnder4s_ShouldBeSuggested()
    {
        var voices = new Dictionary<int, ClusterVoice> { [1] = Voice(0.10), [2] = Voice(0.90, speechMs: 3999) };

        var decision = OwnerMatcher.Decide(voices, Owner);

        decision.Number.ShouldBe(2);
        decision.Kind.ShouldBe(VoiceMatch.Suggested);
    }

    [Test]
    public void Decide_WhenBestIsExactly4s_ShouldBeMatched()
    {
        var voices = new Dictionary<int, ClusterVoice> { [1] = Voice(0.10), [2] = Voice(0.90, speechMs: 4000) };

        OwnerMatcher.Decide(voices, Owner).Kind.ShouldBe(VoiceMatch.Matched);
    }

    [Test]
    public void Decide_WhenOneSpeaker_ShouldNeedNoMargin()
    {
        var voices = new Dictionary<int, ClusterVoice> { [4] = Voice(0.51) };

        var decision = OwnerMatcher.Decide(voices, Owner);

        decision.Number.ShouldBe(4);
        decision.Kind.ShouldBe(VoiceMatch.Matched);
    }

    [Test]
    public void Decide_WhenNoVoices_ShouldBeNone()
    {
        OwnerMatcher.Decide(new Dictionary<int, ClusterVoice>(), Owner).ShouldBe(new OwnerDecision(null, VoiceMatch.None, null));
    }

    [Test]
    public void Decide_WhenAVoiceIsAnotherSize_ShouldSkipIt()
    {
        var voices = new Dictionary<int, ClusterVoice> { [1] = new([1f, 0f], 9000), [2] = Voice(0.80) };

        var decision = OwnerMatcher.Decide(voices, Owner);

        decision.Number.ShouldBe(2);
        decision.Kind.ShouldBe(VoiceMatch.Matched);
    }
}
