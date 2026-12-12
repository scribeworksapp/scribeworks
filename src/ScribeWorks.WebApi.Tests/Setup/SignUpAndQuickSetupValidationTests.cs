using System.Net;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Setup;

// The validation of the sign-up PUT and of quick setup, on the default host (nothing locked, no provider).
[TestFixture]
public class SignUpAndQuickSetupValidationTests : SetupHostFixture
{
    [Test]
    public async Task SignUpPut_BadMode_Is400()
    {
        using var response = await SetupRoutes.PutSignUpAsync(Client, "open", []);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ContractErrors.AssertShapeAsync(response, "setup/error-invalid_mode.json", "mode");
    }

    [TestCase("not a domain")]
    [TestCase("localhost")]
    [TestCase("@example.com")]
    [TestCase("")]
    public async Task SignUpPut_BadDomain_Is400(string domain)
    {
        using var response = await SetupRoutes.PutSignUpAsync(Client, "approval", ["example.com", domain]);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ContractErrors.AssertShapeAsync(response, "setup/error-invalid_domain.json", "allowedDomains");
    }

    [Test]
    public async Task SignUpPut_LowerCasesAndDeDuplicatesTheDomains()
    {
        using var response = await SetupRoutes.PutSignUpAsync(Client, "invite_only", ["Example.COM", "example.com", " b.example.org "]);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await SetupRoutes.BodyAsync(response);
        body["mode"]!.GetValue<string>().ShouldBe("invite_only");
        body["allowedDomains"]!.AsArray().Select(d => d!.GetValue<string>()).ShouldBe(["example.com", "b.example.org"]);
        body["modeLocked"]!.GetValue<bool>().ShouldBeFalse();
        body["domainsLocked"]!.GetValue<bool>().ShouldBeFalse();
    }

    [Test]
    public async Task QuickSetup_MissingKey_Is400()
    {
        using var response = await SetupRoutes.QuickSetupAsync(Client, "openrouter", "  ", null);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ContractErrors.AssertShapeAsync(response, "setup/error-key_refused.json", "apiKey");
    }

    [Test]
    public async Task QuickSetup_MissingBaseUrl_Is400()
    {
        using var response = await SetupRoutes.QuickSetupAsync(Client, "local", null, "not a url");

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ContractErrors.AssertShapeAsync(response, "setup/error-unreachable.json", "baseUrl");
    }

    [TestCase(null)]
    [TestCase("custom")]
    public async Task QuickSetup_BadKind_Is400(string? kind)
    {
        using var response = await SetupRoutes.QuickSetupAsync(Client, kind, "example-key-3f9a", "http://localhost:11434");

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ContractErrors.AssertShapeAsync(response, "setup/error-invalid_kind.json", "kind");
    }
}
