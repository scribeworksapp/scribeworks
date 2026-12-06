using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit;

namespace ScribeWorks.WebApi.Tests.Contracts;

// C8 against its goldens, read by an admin. The goldens show a proxy setup, so this runs with proxy sign-in on (header mode,
// the fake reader finding no identity, which is what makes the check's problem sentence appear).
[TestFixture]
public class SignInContractTests : ProxyApiFixture
{
    [Test]
    public async Task SignInSettings_WhenAdmin_ShouldMatchGolden()
    {
        var body = await Client.GetFromJsonAsync<JsonNode>("/api/admin/sign-in");

        ContractShape.AssertMatches(body, "identity/sign-in-settings.json");
        body.ShouldNotBeNull();
    }

    [Test]
    public async Task SignInCheck_WhenAdmin_ShouldMatchGolden()
    {
        var body = await Client.GetFromJsonAsync<JsonNode>("/api/admin/sign-in/check");

        ContractShape.AssertMatches(body, "identity/sign-in-check.json");
        body.ShouldNotBeNull();
    }

    [Test]
    public async Task SignInSettings_WhenMember_ShouldBe403()
    {
        var member = ClientFor(await TestUsers.ApprovedAsync("member-sign-in@example.test"));

        using var settings = await member.GetAsync("/api/admin/sign-in");
        using var check = await member.GetAsync("/api/admin/sign-in/check");

        settings.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        check.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task SignInCheck_ShouldBeNoStore()
    {
        using var response = await Client.GetAsync("/api/admin/sign-in/check");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        response.Headers.CacheControl!.NoStore.ShouldBeTrue();
    }
}
