using System.Diagnostics;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Matching;
using ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Matching;

// The pure rule for colleagues (C5 rules 1 to 3). Every score is written relative to MatchRules, so a change of number breaks nothing.
[TestFixture]
public class SharedMatcherTests
{
    private const int LENA = 10;
    private const int BOB = 20;
    private const int SAM = 30;
    private const double STEP = 0.02;

    private static readonly SharedPrint Lena = Person("Lena", LENA);
    private static readonly SharedPrint Bob = Person("Bob", BOB);

    private static SharedPrint Person(string name, int dimension) => new(Guid.NewGuid(), name, "sha", SharedShapes.Print(dimension));

    private static SharedPrint Person(string name, float[] print) => new(Guid.NewGuid(), name, "sha", print);

    // A speaker's voice at the given cosine with the print in this dimension.
    private static ClusterVoice At(int dimension, double cosine, int speechMs = 6000) => SharedShapes.Voice(SharedShapes.Scoring(dimension, cosine), speechMs);

    private static ClusterVoice Elsewhere(int dimension = 100, int speechMs = 6000) => SharedShapes.Voice(SharedShapes.Print(dimension), speechMs);

    // What a voice that is the person's own print scores.
    private static readonly double Perfect = OwnerMatcher.ScoreOf(SharedShapes.Print(LENA), SharedShapes.Print(LENA))!.Value;

    private static double Strong => MatchRules.SharedMatchAt + STEP;

    [Test]
    public void Decide_WithNoColleagues_ShouldBeExactlyTheOwnersDecision()
    {
        var owner = SharedShapes.Print(SAM);
        var cases = new Dictionary<int, ClusterVoice>[]
        {
            new() { [1] = Elsewhere(), [2] = At(SAM, 0.80), [3] = At(SAM, 0.30) },
            new() { [1] = At(SAM, 0.40), [2] = At(SAM, 0.36) },
            new() { [1] = At(SAM, 0.90, speechMs: 3000) },
            [],
        };

        foreach (var voices in cases)
        {
            var decision = SharedMatcher.Decide(voices, owner, []);

            decision.Owner.ShouldBe(OwnerMatcher.Decide(voices, owner));
            decision.Colleagues.ShouldBeEmpty();
        }
    }

    [Test]
    public void Decide_WhenColleagueFitsOneSpeaker_ShouldNameThemWithTheirScore()
    {
        var voices = new Dictionary<int, ClusterVoice> { [1] = Elsewhere(), [2] = At(LENA, Strong), [3] = Elsewhere(101) };

        var decision = SharedMatcher.Decide(voices, null, [Lena]);

        var match = decision.Colleagues.ShouldHaveSingleItem();
        match.UserId.ShouldBe(Lena.UserId);
        match.Name.ShouldBe("Lena");
        match.Number.ShouldBe(2);
        match.Score.ShouldBe(Strong, 1e-6);
        decision.Owner.Kind.ShouldBe(VoiceMatch.None);
    }

    [Test]
    public void Decide_WhenScoreUnderSharedMatchAt_ShouldNameNobody()
    {
        var voices = new Dictionary<int, ClusterVoice> { [1] = Elsewhere(), [2] = At(LENA, MatchRules.SharedMatchAt - STEP) };

        SharedMatcher.Decide(voices, null, [Lena]).Colleagues.ShouldBeEmpty();
    }

    [Test]
    public void Decide_WhenScoreReachesSharedMatchAt_ShouldNameThem()
    {
        var voices = new Dictionary<int, ClusterVoice> { [1] = Elsewhere(), [2] = At(LENA, MatchRules.SharedMatchAt + 1e-6) };

        SharedMatcher.Decide(voices, null, [Lena]).Colleagues.ShouldHaveSingleItem().Number.ShouldBe(2);
    }

    [Test]
    public void Decide_WhenSpeakerHasLessThanMinSpeech_ShouldNotNameThemThere()
    {
        var voices = new Dictionary<int, ClusterVoice> { [1] = At(LENA, 0.95, MatchRules.MinSpeechMs - 1), [2] = Elsewhere() };

        SharedMatcher.Decide(voices, null, [Lena]).Colleagues.ShouldBeEmpty();
    }

    [Test]
    public void Decide_WhenAShortStretchAlsoFitsTheColleague_ShouldStillNameTheLongSpeaker()
    {
        var voices = new Dictionary<int, ClusterVoice>
        {
            [1] = At(LENA, Strong, MatchRules.MinSpeechMs),
            [2] = At(LENA, Strong - 0.001, MatchRules.MinSpeechMs - 1),
        };

        SharedMatcher.Decide(voices, null, [Lena]).Colleagues.ShouldHaveSingleItem().Number.ShouldBe(1);
    }

    [Test]
    public void Decide_WhenAShortStretchFitsAnotherColleagueBetter_ShouldNotBlockTheLongSpeaker()
    {
        var voices = new Dictionary<int, ClusterVoice>
        {
            [1] = At(LENA, Strong),
            [2] = At(BOB, 0.99, MatchRules.MinSpeechMs - 1),
        };

        var matches = SharedMatcher.Decide(voices, null, [Lena, Bob]).Colleagues;

        matches.ShouldHaveSingleItem().UserId.ShouldBe(Lena.UserId);
    }

    [Test]
    public void Decide_WhenColleagueFitsTwoSpeakers_ShouldNameTheBetterOneOnly()
    {
        var voices = new Dictionary<int, ClusterVoice>
        {
            [1] = At(LENA, MatchRules.SharedMatchAt + 0.2),
            [2] = At(LENA, MatchRules.SharedMatchAt + 0.2 - MatchRules.Margin - 0.01),
        };

        var matches = SharedMatcher.Decide(voices, null, [Lena]).Colleagues;

        matches.ShouldHaveSingleItem().Number.ShouldBe(1);
    }

    [Test]
    public void Decide_WhenTwoSpeakersFitTheColleagueWithinTheMargin_ShouldNameNobody()
    {
        var voices = new Dictionary<int, ClusterVoice>
        {
            [1] = At(LENA, MatchRules.SharedMatchAt + 0.2),
            [2] = At(LENA, MatchRules.SharedMatchAt + 0.2 - MatchRules.Margin + 0.01),
        };

        SharedMatcher.Decide(voices, null, [Lena]).Colleagues.ShouldBeEmpty();
    }

    [Test]
    public void Decide_WhenTwoColleaguesAreWithinThePersonMargin_ShouldNameNeither()
    {
        // The speaker is Lena's voice exactly, and Bob's print is a little less like it than Lena's, by less than the margin.
        var heard = SharedShapes.Print(LENA);
        var near = Person("Bob", SharedShapes.Like(heard, Perfect - MatchRules.PersonMargin + 0.01));
        var voices = new Dictionary<int, ClusterVoice> { [1] = Elsewhere(), [2] = SharedShapes.Voice(heard) };

        SharedMatcher.Decide(voices, null, [Lena, near]).Colleagues.ShouldBeEmpty();
    }

    [Test]
    public void Decide_WhenAheadOfTheOtherColleagueByExactlyThePersonMargin_ShouldCountAsAhead()
    {
        var heard = SharedShapes.Print(LENA);
        var behind = Person("Bob", SharedShapes.Like(heard, Perfect - MatchRules.PersonMargin + SharedShapes.JUST_UNDER));
        var voices = new Dictionary<int, ClusterVoice> { [1] = Elsewhere(), [2] = SharedShapes.Voice(heard) };

        var matches = SharedMatcher.Decide(voices, null, [Lena, behind]).Colleagues;

        matches.ShouldHaveSingleItem().UserId.ShouldBe(Lena.UserId);
    }

    [Test]
    public void Decide_WhenAheadOfTheOwnerByExactlyThePersonMargin_ShouldCountAsAhead()
    {
        var heard = SharedShapes.Print(LENA);
        var owner = SharedShapes.Like(heard, Perfect - MatchRules.PersonMargin + SharedShapes.JUST_UNDER);
        var voices = new Dictionary<int, ClusterVoice> { [1] = Elsewhere(), [2] = SharedShapes.Voice(heard) };

        SharedMatcher.Decide(voices, owner, [Lena]).Colleagues.ShouldHaveSingleItem().Number.ShouldBe(2);
    }

    [Test]
    public void Decide_WhenAheadOfTheOwnersNextSpeakerByExactlyTheMargin_ShouldCountAsAhead()
    {
        var voices = new Dictionary<int, ClusterVoice>
        {
            [1] = SharedShapes.Voice(SharedShapes.Print(LENA)),
            [2] = SharedShapes.Voice(SharedShapes.Like(SharedShapes.Print(LENA), Perfect - MatchRules.Margin + SharedShapes.JUST_UNDER)),
        };

        SharedMatcher.Decide(voices, null, [Lena]).Colleagues.ShouldHaveSingleItem().Number.ShouldBe(1);
    }

    [Test]
    public void Decide_WhenAColleagueIsCloserToTheSpeakerThanTheOwnerButNotAhead_ShouldNameNeither()
    {
        var voices = new Dictionary<int, ClusterVoice>
        {
            [1] = Elsewhere(),
            [2] = SharedShapes.Voice(Mixed(LENA, Strong, SAM, Strong - (MatchRules.PersonMargin / 2))),
        };

        SharedMatcher.Decide(voices, SharedShapes.Print(SAM), [Lena]).Colleagues.ShouldBeEmpty();
    }

    [Test]
    public void Decide_WhenColleagueWinsTheSpeakerTheOwnerPicked_ShouldGiveTheOwnerNothing()
    {
        var ownerScore = Math.Max(MatchRules.SuggestAt + 0.01, Strong - MatchRules.PersonMargin - 0.05);
        var voices = new Dictionary<int, ClusterVoice> { [1] = Elsewhere(), [2] = SharedShapes.Voice(Mixed(LENA, Strong, SAM, ownerScore)) };

        var decision = SharedMatcher.Decide(voices, SharedShapes.Print(SAM), [Lena]);

        decision.Colleagues.ShouldHaveSingleItem().Number.ShouldBe(2);
        decision.Owner.ShouldBe(new OwnerDecision(null, VoiceMatch.None, null));
    }

    [Test]
    public void Decide_WhenAColleagueAtSharedMatchAtIsCloseToTheOwnerButNotAhead_ShouldOnlySuggestTheOwner()
    {
        var ownerScore = Math.Max(MatchRules.MatchAt + 0.05, MatchRules.SharedMatchAt + (MatchRules.PersonMargin / 2));
        var voices = new Dictionary<int, ClusterVoice>
        {
            [1] = Elsewhere(),
            [2] = SharedShapes.Voice(Mixed(SAM, ownerScore, LENA, MatchRules.SharedMatchAt + 1e-6)),
        };

        var decision = SharedMatcher.Decide(voices, SharedShapes.Print(SAM), [Lena]);

        decision.Colleagues.ShouldBeEmpty();
        decision.Owner.Number.ShouldBe(2);
        decision.Owner.Kind.ShouldBe(VoiceMatch.Suggested);
    }

    [Test]
    public void Decide_WhenAColleagueJustUnderSharedMatchAtIsHigherThanTheOwner_ShouldKeepTheOwnerMatched()
    {
        var ownerScore = Math.Max(MatchRules.MatchAt + 0.02, MatchRules.SharedMatchAt - 0.05);
        var voices = new Dictionary<int, ClusterVoice>
        {
            [1] = Elsewhere(),
            [2] = SharedShapes.Voice(Mixed(SAM, ownerScore, LENA, MatchRules.SharedMatchAt - 0.01)),
        };

        var decision = SharedMatcher.Decide(voices, SharedShapes.Print(SAM), [Lena]);

        decision.Colleagues.ShouldBeEmpty();
        decision.Owner.Number.ShouldBe(2);
        decision.Owner.Kind.ShouldBe(VoiceMatch.Matched);
    }

    [Test]
    public void Decide_WhenAColleagueIsWellBehindTheOwner_ShouldKeepTheOwnerMatched()
    {
        var owner = SharedShapes.Print(SAM);
        var ownerScore = Math.Max(MatchRules.MatchAt, MatchRules.SharedMatchAt) + MatchRules.PersonMargin + 0.05;
        var voices = new Dictionary<int, ClusterVoice>
        {
            [1] = Elsewhere(),
            [2] = SharedShapes.Voice(Mixed(SAM, ownerScore, LENA, ownerScore - MatchRules.PersonMargin - 0.05)),
        };

        var decision = SharedMatcher.Decide(voices, owner, [Lena]);

        decision.Colleagues.ShouldBeEmpty();
        decision.Owner.Kind.ShouldBe(VoiceMatch.Matched);
    }

    [Test]
    public void Decide_WhenSpeakerIsNotChangeable_ShouldNotNameThemThereOrOnAnotherSpeaker()
    {
        // Lena's voice is on speaker 1, which a person named by hand, and also, less strongly, on speaker 2.
        var voices = new Dictionary<int, ClusterVoice>
        {
            [1] = At(LENA, 0.99),
            [2] = At(LENA, MatchRules.SharedMatchAt + 0.01),
        };

        var decision = SharedMatcher.Decide(voices, null, [Lena], new HashSet<int> { 2 });

        decision.Colleagues.ShouldBeEmpty();
    }

    [Test]
    public void Decide_WhenColleaguePrintIsAnotherSize_ShouldSkipIt()
    {
        var other = Person("Bob", SharedShapes.Print(BOB, dim: 64));
        var voices = new Dictionary<int, ClusterVoice> { [1] = Elsewhere(), [2] = At(LENA, Strong) };

        SharedMatcher.Decide(voices, null, [other, Lena]).Colleagues.ShouldHaveSingleItem().UserId.ShouldBe(Lena.UserId);
    }

    [Test]
    public void Decide_With300PrintsAndSixSpeakers_ShouldDecideWellUnderASecond()
    {
        var colleagues = Enumerable.Range(0, 300).Select(i => Person($"Person {i}", SharedShapes.Print(i % 150))).ToList();
        var voices = Enumerable.Range(1, 6).ToDictionary(n => n, n => At(n, 0.9));
        SharedMatcher.Decide(voices, SharedShapes.Print(SAM), colleagues);

        var clock = Stopwatch.StartNew();
        var decision = SharedMatcher.Decide(voices, SharedShapes.Print(SAM), colleagues);
        clock.Stop();

        clock.Elapsed.ShouldBeLessThan(TimeSpan.FromSeconds(1));
        decision.Colleagues.ShouldNotBeNull();
    }

    // A voice that scores the first number with the print of one person and the second with another's.
#pragma warning disable AG0018 // a print is a float[] by contract
    private static float[] Mixed(int first, double firstScore, int second, double secondScore)
    {
        var voice = new float[FakeVoiceEmbedder.DIM];
        voice[first] = (float)(firstScore / 0.8);
        voice[second] = (float)(secondScore / 0.8);
        return voice;
    }
#pragma warning restore AG0018
}
