using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Data;

[TestFixture]
public class VoiceGuardTests : VoiceFixture
{
    [Test]
    public async Task RequireOn_WhenSwitchOff_ShouldThrowConflictVoiceProfilesOff()
    {
        await Voice.SetSwitchAsync(on: false);
        using var scope = Factory.Services.CreateScope();
        var guard = scope.ServiceProvider.GetRequiredService<VoiceGuard>();

        var thrown = await Should.ThrowAsync<ConflictException>(() => guard.RequireOnAsync());

        thrown.Message.ShouldBe("voice_profiles_off");
        (await guard.IsOnAsync()).ShouldBeFalse();
    }

    [Test]
    public async Task RequireOn_WhenSwitchOn_ShouldPass()
    {
        await Voice.SetSwitchAsync(on: true);
        using var scope = Factory.Services.CreateScope();
        var guard = scope.ServiceProvider.GetRequiredService<VoiceGuard>();

        await guard.RequireOnAsync();

        (await guard.IsOnAsync()).ShouldBeTrue();
    }
}
