using System.Net;
using ScribeWorks.WebApi.Features.Accounts.SignUp;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Setup;

// The environment sets both the mode and the domains: Who can join is left out, and the sign-up routes lock both parts.
[TestFixture]
public class AdminSetupBothVariablesTests : SetupHostFixture
{
    protected override Dictionary<string, string?> MoreConfig => new()
    {
        [SignUpSettings.SIGNUP_ENABLED_KEY] = "false",
        [SignUpSettings.ALLOWED_DOMAINS_KEY] = "Example.com, example.org",
    };

    [Test]
    public async Task AdminSetup_WhenBothSignUpVariablesSet_HidesWhoCanJoin()
    {
        var body = await SetupAsync();

        body["whoCanJoin"]!["show"]!.GetValue<bool>().ShouldBeFalse();
        body["whoCanJoin"]!["reason"]!.GetValue<string>().ShouldBe("environment");
        body["aiProvider"]!["show"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task SignUp_WhenBothVariablesSet_LocksBothParts()
    {
        var body = await SetupRoutes.BodyAsync(await SetupRoutes.GetSignUpAsync(Client));

        ContractShape.AssertMatches(body, "identity/sign-up-settings.json");
        body["mode"]!.GetValue<string>().ShouldBe("invite_only");
        body["allowedDomains"]!.AsArray().Select(d => d!.GetValue<string>()).ShouldBe(["example.com", "example.org"]);
        body["modeLocked"]!.GetValue<bool>().ShouldBeTrue();
        body["domainsLocked"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task SignUpPut_WhenLockedPartChanges_Is409()
    {
        using var mode = await SetupRoutes.PutSignUpAsync(Client, "approval", ["example.com", "example.org"]);
        using var domains = await SetupRoutes.PutSignUpAsync(Client, "invite_only", ["example.com"]);

        mode.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        await ContractErrors.AssertShapeAsync(mode, "setup/error-locked_by_environment.json");
        domains.StatusCode.ShouldBe(HttpStatusCode.Conflict);
    }

    [Test]
    public async Task SignUpPut_WhenLockedPartsAreUnchanged_Is200()
    {
        using var response = await SetupRoutes.PutSignUpAsync(Client, "invite_only", ["EXAMPLE.org", "example.com", "example.com"]);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }
}
