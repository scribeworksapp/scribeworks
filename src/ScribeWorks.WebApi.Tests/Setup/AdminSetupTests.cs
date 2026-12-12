using System.Net;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Setup;

// The default scenario: Google sign-in, no provider, nothing in the environment.
[TestFixture]
public class AdminSetupTests : SetupHostFixture
{
    [Test]
    public async Task AdminSetup_WhenNoProvider_ShowsBothStepsForGoogle()
    {
        var body = await SetupAsync();

        ContractShape.AssertMatches(body, "setup/admin-setup.json");
        body["aiProvider"]!["show"]!.GetValue<bool>().ShouldBeTrue();
        body["aiProvider"]!["reason"].ShouldBeNull();
        body["aiProvider"]!["providerName"].ShouldBeNull();
        body["whoCanJoin"]!["show"]!.GetValue<bool>().ShouldBeTrue();
        body["whoCanJoin"]!["reason"].ShouldBeNull();
    }

    [Test]
    public async Task AdminRoutes_WhenMember_Are403()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("member.setup@example.test"));

        (await member.GetAsync("/api/admin/setup")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await SetupRoutes.GetSignUpAsync(member)).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await SetupRoutes.PutSignUpAsync(member, "approval", [])).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await SetupRoutes.QuickSetupAsync(member, "openrouter", "example-key-3f9a", null)).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }
}
