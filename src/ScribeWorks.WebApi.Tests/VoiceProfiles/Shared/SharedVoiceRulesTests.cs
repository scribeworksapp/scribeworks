using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Shared;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Shared;

[TestFixture]
public class SharedVoiceRulesTests
{
    private const string POLICY = "https://example.com/voice-policy";

    private static VoiceEvent Consent(string version = SharedConsentVersion.Current, string? policy = POLICY)
        => new() { Id = Guid.NewGuid(), Kind = VoiceEventKind.SharedConsented, Client = "web", SharedVersion = version, PolicyUrl = policy };

    [Test]
    public void StateOf_WithNoConsent_ShouldBeOwn()
    {
        SharedVoiceRules.StateOf(true, null, POLICY).ShouldBe(SharedVoiceRules.OWN);
    }

    [Test]
    public void StateOf_WithCurrentConsentAndSwitchOn_ShouldBeEveryone()
    {
        SharedVoiceRules.StateOf(true, Consent(), POLICY).ShouldBe(SharedVoiceRules.EVERYONE);
    }

    [Test]
    public void StateOf_WithCurrentConsentAndSwitchOff_ShouldBePaused()
    {
        SharedVoiceRules.StateOf(false, Consent(), POLICY).ShouldBe(SharedVoiceRules.PAUSED);
    }

    [TestCase(true)]
    [TestCase(false)]
    public void StateOf_WithAnotherVersion_ShouldBeNeedsConsentWhateverTheSwitch(bool switchOn)
    {
        SharedVoiceRules.StateOf(switchOn, Consent(version: "shared-0"), POLICY).ShouldBe(SharedVoiceRules.NEEDS_CONSENT);
    }

    [Test]
    public void StateOf_WithAnotherPolicyAddressAndSwitchOff_ShouldBeNeedsConsentNotPaused()
    {
        SharedVoiceRules.StateOf(false, Consent(policy: "https://example.com/older"), POLICY).ShouldBe(SharedVoiceRules.NEEDS_CONSENT);
    }

    [Test]
    public void ClearVoice_ShouldClearTheMatchTheScoreTheModelAndTheColleague()
    {
        var speaker = new Speaker { VoiceMatch = VoiceMatch.Matched, VoiceScore = 0.8, VoiceModelSha = "abc", VoiceUserId = Guid.NewGuid() };

        speaker.ClearVoice();

        (speaker.VoiceMatch, speaker.VoiceScore, speaker.VoiceModelSha, speaker.VoiceUserId).ShouldBe((VoiceMatch.None, null, null, null));
    }
}
