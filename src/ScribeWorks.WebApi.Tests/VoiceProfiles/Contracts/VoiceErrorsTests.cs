using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Contracts;

public class VoiceErrorsTests
{
    [Test]
    public void Codes_ShouldMatchTheErrorGoldens()
    {
        Golden.Load("voice-profiles/error-voice-profiles-off.json")["error"]!.GetValue<string>().ShouldBe(VoiceErrors.PROFILES_OFF);
        Golden.Load("voice-profiles/error-voice-keys-missing.json")["error"]!.GetValue<string>().ShouldBe(VoiceErrors.KEYS_MISSING);
    }
}
