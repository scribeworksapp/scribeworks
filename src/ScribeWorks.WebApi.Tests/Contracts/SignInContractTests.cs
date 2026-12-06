using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;

namespace ScribeWorks.WebApi.Tests.Contracts;

// C8 against its goldens, read by an admin. The service behind them is a fake until Settings › Sign-in lands.
[TestFixture]
public class SignInContractTests : ApiTestFixture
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
