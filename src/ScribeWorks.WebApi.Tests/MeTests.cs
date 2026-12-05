using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Dtos;

namespace ScribeWorks.WebApi.Tests;

[TestFixture]
public class MeTests : ApiTestFixture
{
    [Test]
    public async Task Me_WhenAnonymous_ShouldReturnSignedOut()
    {
        var response = await AnonymousClient.GetAsync("/api/me");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await response.Content.ReadFromJsonAsync<JsonNode>();
        ContractShape.AssertMatches(body, "identity/me-signed-out.json");
        body!["signedIn"]!.GetValue<bool>().ShouldBeFalse();
    }

    [Test]
    public async Task Me_WhenAdminEmailSignsInFirst_ShouldBeApprovedAdmin()
    {
        var response = await Client.GetAsync("/api/me");

        var body = await response.Content.ReadFromJsonAsync<JsonNode>();
        ContractShape.AssertMatches(body, "identity/me.json");
        var me = body.Deserialize<MeDto>(new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        me.SignedIn.ShouldBeTrue();
        me.Email.ShouldBe(ADMIN_EMAIL);
        me.State.ShouldBe("approved");
        me.IsAdmin.ShouldBeTrue();
    }

    [Test]
    public async Task Me_WhenAdminEmailSignsInAfterAnAdminExists_ShouldBePending()
    {
        // The server restarts with a different admin email while the first admin is already in the database.
        const string latecomer = "latecomer@example.test";
        using var restarted = TestAppFactory.Create(DbPath, latecomer, Clock);
        using var client = ClientFor(restarted, latecomer);

        var me = (await client.GetFromJsonAsync<MeDto>("/api/me"))!;

        me.State.ShouldBe("pending");
        me.IsAdmin.ShouldBeFalse();
    }

    [Test]
    public async Task Me_WhenOtherEmailSignsIn_ShouldBePending()
    {
        using var client = ClientFor("someone@example.test");

        var me = (await client.GetFromJsonAsync<MeDto>("/api/me"))!;

        me.SignedIn.ShouldBeTrue();
        me.State.ShouldBe("pending");
        me.IsAdmin.ShouldBeFalse();
    }
}
