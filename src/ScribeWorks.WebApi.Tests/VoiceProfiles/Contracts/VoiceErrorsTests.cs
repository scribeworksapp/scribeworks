using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Infrastructure;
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

    [Test]
    public void SharedCodes_ShouldMatchTheirGoldens()
    {
        ContractErrors.RoundTrip<ErrorResponse>("voice-profiles/error-shared-matching-off.json").Error.ShouldBe(VoiceErrors.SHARED_OFF);
        ContractErrors.RoundTrip<ErrorResponse>("voice-profiles/error-places-required.json").Error.ShouldBe(VoiceErrors.PLACES_REQUIRED);
    }
}
