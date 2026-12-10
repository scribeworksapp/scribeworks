using ScribeWorks.WebApi.Features.VoiceProfiles;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles;

[TestFixture]
public class VoiceProfileRulesTests
{
    private const string MODEL = "53cab20b00000000000000000000000000000000000000000000000000004574";
    private const string POLICY = "https://example.com/voice-policy";

    private static VoiceProfile Profile(string modelSha = MODEL, string consentVersion = "1")
        => new() { Id = Guid.NewGuid(), UserId = Guid.NewGuid(), ModelSha = modelSha, Print = [1], ConsentVersion = consentVersion };

    [Test]
    public void StateOf_WhenAllCurrent_ShouldBeReady()
    {
        var state = VoiceProfileRules.StateOf(Profile(), POLICY, POLICY, "1", MODEL, printReadable: true);

        state.ShouldBe("ready");
        VoiceProfileRules.IsUsable(state).ShouldBeTrue();
    }

    [Test]
    public void StateOf_WhenModelShaDiffers_ShouldBeNeedsRemake()
    {
        var state = VoiceProfileRules.StateOf(Profile(modelSha: "another"), POLICY, POLICY, "1", MODEL, printReadable: true);

        state.ShouldBe("needs_remake");
        VoiceProfileRules.IsUsable(state).ShouldBeFalse();
    }

    [Test]
    public void StateOf_WhenConsentVersionDiffers_ShouldBeNeedsConsent()
    {
        var state = VoiceProfileRules.StateOf(Profile(consentVersion: "1"), POLICY, POLICY, "2", MODEL, printReadable: true);

        state.ShouldBe("needs_consent");
        VoiceProfileRules.IsUsable(state).ShouldBeFalse();
    }

    [Test]
    public void StateOf_WhenPolicyUrlDiffers_ShouldBeNeedsConsent()
    {
        VoiceProfileRules.StateOf(Profile(), POLICY, "https://example.com/new-policy", "1", MODEL, printReadable: true).ShouldBe("needs_consent");
        VoiceProfileRules.StateOf(Profile(), null, POLICY, "1", MODEL, printReadable: true).ShouldBe("needs_consent");
    }

    [Test]
    public void StateOf_WhenBothDiffer_ShouldBeNeedsConsent()
    {
        var state = VoiceProfileRules.StateOf(Profile(modelSha: "another"), POLICY, "https://example.com/new-policy", "1", MODEL, printReadable: false);

        state.ShouldBe("needs_consent");
    }

    [Test]
    public void StateOf_WhenPrintUnreadable_ShouldBeNeedsRemake()
    {
        var state = VoiceProfileRules.StateOf(Profile(), POLICY, POLICY, "1", MODEL, printReadable: false);

        state.ShouldBe("needs_remake");
        VoiceProfileRules.IsUsable(state).ShouldBeFalse();
    }
}
