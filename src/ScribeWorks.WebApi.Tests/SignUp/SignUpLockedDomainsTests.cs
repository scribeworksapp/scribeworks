using System.Net;
using ScribeWorks.WebApi.Features.Accounts.SignUp;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Setup;

namespace ScribeWorks.WebApi.Tests.SignUp;

// D12: the domains are a variable, so changing them is refused; the mode is free and is saved.
[TestFixture]
public class SignUpLockedDomainsTests : SetupHostFixture
{
    protected override Dictionary<string, string?> MoreConfig => new() { [SignUpSettings.ALLOWED_DOMAINS_KEY] = "locked.example" };

    [Test]
    public async Task SignUpPut_LockedDomains_Is409()
    {
        using var response = await SetupRoutes.PutSignUpAsync(Client, "approval", ["other.example"]);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        await ContractErrors.AssertShapeAsync(response, "setup/error-locked_by_environment.json");
    }

    [Test]
    public async Task SignUpPut_WhenOnlyModeChanges_StoresTheMode()
    {
        using var response = await SetupRoutes.PutSignUpAsync(Client, "invite_only", ["locked.example"]);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await SetupRoutes.BodyAsync(await SetupRoutes.GetSignUpAsync(Client));
        body["mode"]!.GetValue<string>().ShouldBe("invite_only");
        body["domainsLocked"]!.GetValue<bool>().ShouldBeTrue();
    }
}
