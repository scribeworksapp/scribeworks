using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Findings;

[TestFixture]
public class FindingsPageTests : ApiTestFixture
{
    private const string URL = "/api/findings";
    private const string ADMIN_URL = "/api/admin/findings";

    [Test]
    [Order(1)]
    public async Task Get_WhenNobodyChangedAnything_ShouldBeOnAndTellOnlyAnAdmin()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("member@example.test"));

        var mine = await JsonOf(await member.GetAsync(URL));
        var admins = await JsonOf(await Client.GetAsync(URL));

        ContractShape.AssertMatches(admins, "findings/on.json");
        admins["start"]!["app"]!.GetValue<string>().ShouldBe("ScribeWorks");
        admins["tellAdmin"]!.GetValue<bool>().ShouldBeTrue();
        mine["tellAdmin"]!.GetValue<bool>().ShouldBeFalse();
        mine["start"]!["person"]!.GetValue<string>().ShouldNotBe(admins["start"]!["person"]!.GetValue<string>());
    }

    [Test]
    [Order(2)]
    public async Task NoticeSeen_WhenOneAdminPutsItAway_ShouldBeGoneForAnother()
    {
        using var other = ClientFor(await TestUsers.AdminAsync("other-admin@example.test"));

        (await Client.PostAsync($"{ADMIN_URL}/notice/seen", null)).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var view = await JsonOf(await other.GetAsync(URL));
        view["tellAdmin"]!.GetValue<bool>().ShouldBeFalse();
        view["start"].ShouldNotBeNull();
    }

    [Test]
    [Order(3)]
    public async Task Set_WhenTurnedOffAndOn_ShouldStopAndStartCounting()
    {
        var off = await JsonOf(await Client.PutAsJsonAsync(ADMIN_URL, new { enabled = false }));
        var whileOff = await JsonOf(await Client.GetAsync(URL));
        var on = await JsonOf(await Client.PutAsJsonAsync(ADMIN_URL, new { enabled = true }));
        var whileOn = await JsonOf(await Client.GetAsync(URL));

        ContractShape.AssertMatches(off, "findings/admin.json");
        off["enabled"]!.GetValue<bool>().ShouldBeFalse();
        off["offByEnvironment"]!.GetValue<bool>().ShouldBeFalse("the admin's own switch isn't the environment");
        whileOff["start"].ShouldBeNull();
        on["enabled"]!.GetValue<bool>().ShouldBeTrue();
        whileOn["start"].ShouldNotBeNull();
    }

    [Test]
    public async Task AdminEndpoints_WhenNotAnAdmin_ShouldRefuse()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("not-admin@example.test"));

        (await member.GetAsync(ADMIN_URL)).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await member.PutAsJsonAsync(ADMIN_URL, new { enabled = false })).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await member.PostAsync($"{ADMIN_URL}/notice/seen", null)).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await AnonymousClient.GetAsync(URL)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    private static async Task<JsonNode> JsonOf(HttpResponseMessage response)
    {
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonNode>())!;
    }
}
