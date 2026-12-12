using System.Net;
using ScribeWorks.WebApi.Features.Accounts.SignUp;

namespace ScribeWorks.WebApi.Tests.Setup;

// Only the mode is set by the environment: it is locked and the domains are not, and Who can join still shows.
[TestFixture]
public class SignUpModeVariableTests : SetupHostFixture
{
    protected override Dictionary<string, string?> MoreConfig => new() { [SignUpSettings.SIGNUP_ENABLED_KEY] = "false" };

    [Test]
    public async Task SignUp_WhenModeVariableSet_IsLocked()
    {
        var body = await SetupRoutes.BodyAsync(await SetupRoutes.GetSignUpAsync(Client));

        body["mode"]!.GetValue<string>().ShouldBe("invite_only");
        body["modeLocked"]!.GetValue<bool>().ShouldBeTrue();
        body["domainsLocked"]!.GetValue<bool>().ShouldBeFalse();
        (await SetupAsync())["whoCanJoin"]!["show"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task SignUpPut_WhenModeIsLocked_ChangesToTheDomainsAreAllowed()
    {
        using var domains = await SetupRoutes.PutSignUpAsync(Client, "invite_only", ["example.net"]);
        using var mode = await SetupRoutes.PutSignUpAsync(Client, "approval", ["example.net"]);

        domains.StatusCode.ShouldBe(HttpStatusCode.OK);
        mode.StatusCode.ShouldBe(HttpStatusCode.Conflict);
    }
}
