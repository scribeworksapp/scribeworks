using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Recordings.Sharing.Contracts;
using ScribeWorks.WebApi.Tests.Agents.Mcp;

namespace ScribeWorks.WebApi.Tests.Tags;

// The whole tag path with the real parts (SCR-1605): a person's tags go to the model, come back with the summary, and show up on
// the card, the list, the filter, the agent tools and the webhooks, and nowhere else. Only the model's socket and the webhook
// receiver are stubbed (TagJourneyFixture).
[TestFixture]
[CancelAfter(120000)]
public class TagJourneyTests : TagJourneyFixture
{
    private const string ACME = "Acme rollout";
    private const string BOARD = "Board";
    private const string BARE = "Zq without words";

    [Test]
    public async Task ASummary_ShouldBringItsTagsEverywhere()
    {
        var (email, person) = await NewMemberAsync();
        using var _ = person;
        await TagKit.AddAsync(person, ACME, "Anything about the Acme rollout");
        var board = await TagKit.AddAsync(person, BOARD, "Board meetings and board papers");
        await TagKit.AddAsync(person, BARE);
        var url = await AddWebhookAsync(person, "user");
        ModelTags = "board, Imaginary";

        var id = await UploadSummarisedAsync(person);

        var asked = SummaryRequests.ShouldHaveSingleItem();
        asked.ShouldContain(ACME);
        asked.ShouldContain(BOARD);
        asked.ShouldNotContain(BARE);
        asked.ShouldContain("Anything about the Acme rollout");

        var card = await CardAsync(person, id);
        TagNames(card["tags"]).ShouldBe([BOARD]);
        card["markdown"]!.GetValue<string>().ShouldNotContain("Tags:");

        var row = (await ListAsync(person, "")).Single(r => r!["id"]!.GetValue<Guid>() == id)!;
        TagNames(row["tags"]).ShouldBe([BOARD]);
        (await ListAsync(person, $"?tag={board}")).Select(r => r!["id"]!.GetValue<Guid>()).ShouldBe([id]);

        await using var agent = await McpTestClient.ForAgentAsync(this, email, "read");
        var (listFailed, listed) = await agent.CallToolAsync("list_recordings", new { tag = "BOARD" });
        listFailed.ShouldBeFalse();
        var mine = listed.GetProperty("recordings").EnumerateArray().Single(r => r.GetProperty("id").GetGuid() == id);
        mine.GetProperty("tags").EnumerateArray().Select(t => t.GetString()).ShouldBe([BOARD]);
        var (getFailed, got) = await agent.CallToolAsync("get_recording", new { recording = id });
        getFailed.ShouldBeFalse();
        got.GetProperty("tags").EnumerateArray().Select(t => t.GetString()).ShouldBe([BOARD]);

        var body = await SummaryReadyAsync(url, id);
        body["summary"]!["tags"]!.AsArray().Select(t => t!.GetValue<string>()).ShouldBe([BOARD]);
    }

    [Test]
    public async Task ARegenerate_ShouldReplaceTagsAddedByHand()
    {
        var (_, person) = await NewMemberAsync();
        using var _ = person;
        var acme = await TagKit.AddAsync(person, ACME, "Anything about the Acme rollout");
        await TagKit.AddAsync(person, BOARD, "Board meetings and board papers");
        var bare = await TagKit.AddAsync(person, BARE);
        ModelTags = "none";
        var id = await UploadSummarisedAsync(person);
        TagNames((await CardAsync(person, id))["tags"]).ShouldBeEmpty();
        await TagKit.PutOnAsync(person, id, acme);
        await TagKit.PutOnAsync(person, id, bare);
        TagNames((await CardAsync(person, id))["tags"]).ShouldBe([ACME, BARE]);
        ModelTags = BOARD;

        await RegenerateAsync(person, id);

        TagNames((await CardAsync(person, id))["tags"]).ShouldBe([BOARD]);
        (await ListAsync(person, "")).Single(r => r!["id"]!.GetValue<Guid>() == id)!["tags"]!.AsArray().Count.ShouldBe(1);
    }

    [Test]
    public async Task SomeoneItIsSharedWith_ShouldFindNoTags()
    {
        var (_, owner) = await NewMemberAsync();
        var (viewerEmail, viewer) = await NewMemberAsync();
        using var _o = owner;
        using var _v = viewer;
        const string SECRET = "Zq confidential";
        await TagKit.AddAsync(owner, SECRET, "Anything confidential");
        ModelTags = SECRET;
        var id = await UploadSummarisedAsync(owner);
        TagNames((await CardAsync(owner, id))["tags"]).ShouldBe([SECRET]);
        var found = await Client.GetFromJsonAsync<PeopleSearchView>($"/api/people?q={Uri.EscapeDataString(viewerEmail)}");
        var viewerId = found!.People.Single(p => p.Email == viewerEmail).UserId;
        (await owner.PostAsJsonAsync($"/api/recordings/{id}/sharing/people", new AddSharePeopleRequest([viewerId]))).EnsureSuccessStatusCode();

        var page = await viewer.GetStringAsync($"/api/recordings/{id}");
        var list = await viewer.GetStringAsync("/api/recordings?owner=others");

        page.ShouldContain(id.ToString());
        list.ShouldContain(id.ToString());
        page.ShouldNotContain(SECRET);
        list.ShouldNotContain(SECRET);
    }

    [Test]
    public async Task AServerWebhook_ShouldCarryTheTags()
    {
        var (_, person) = await NewMemberAsync();
        using var _ = person;
        await TagKit.AddAsync(person, BOARD, "Board meetings and board papers");
        var url = await AddWebhookAsync(Client, "server");
        ModelTags = BOARD;

        var id = await UploadSummarisedAsync(person);

        var body = await SummaryReadyAsync(url, id);
        body["summary"]!["tags"]!.AsArray().Select(t => t!.GetValue<string>()).ShouldBe([BOARD]);
    }

    [Test]
    public async Task ARenamedTag_ShouldShowItsNewNameOnOldRecordings()
    {
        var (_, person) = await NewMemberAsync();
        using var _ = person;
        var board = await TagKit.AddAsync(person, BOARD, "Board meetings and board papers");
        ModelTags = BOARD;
        var id = await UploadSummarisedAsync(person);

        (await person.PutAsJsonAsync($"/api/tags/{board}", new { name = "Trustees", description = "Board meetings and board papers", colour = "#5562d6" })).EnsureSuccessStatusCode();

        TagNames((await CardAsync(person, id))["tags"]).ShouldBe(["Trustees"]);
        TagNames((await ListAsync(person, "")).Single(r => r!["id"]!.GetValue<Guid>() == id)!["tags"]).ShouldBe(["Trustees"]);
    }

    [Test]
    public async Task ADeletedTag_ShouldBeGoneEverywhere()
    {
        var (email, person) = await NewMemberAsync();
        using var _ = person;
        var board = await TagKit.AddAsync(person, BOARD, "Board meetings and board papers");
        ModelTags = BOARD;
        var id = await UploadSummarisedAsync(person);

        (await person.DeleteAsync($"/api/tags/{board}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        TagNames((await CardAsync(person, id))["tags"]).ShouldBeEmpty();
        var rows = await ListAsync(person, $"?tag={board}");
        rows.Single(r => r!["id"]!.GetValue<Guid>() == id)!["tags"]!.AsArray().ShouldBeEmpty();
        await using var agent = await McpTestClient.ForAgentAsync(this, email, "read");
        var (_, got) = await agent.CallToolAsync("get_recording", new { recording = id });
        got.GetProperty("tags").GetArrayLength().ShouldBe(0);
        var (refused, message) = await agent.CallToolAsync("list_recordings", new { tag = BOARD });
        refused.ShouldBeTrue();
        message.GetString().ShouldBe("You have no tags yet. Add them in Settings › Tags.");
    }

    [Test]
    public async Task WithNoTags_TheRequestShouldNotMentionThem()
    {
        var (_, person) = await NewMemberAsync();
        var (_, other) = await NewMemberAsync();
        using var _p = person;
        using var _o = other;
        await TagKit.AddAsync(other, BARE);

        await UploadSummarisedAsync(person);
        await UploadSummarisedAsync(other);

        var requests = SummaryRequests;
        requests.Count.ShouldBe(2);
        requests.ShouldAllBe(r => !r.Contains("Tags") && !r.Contains(BARE));
        requests[1].ShouldBe(requests[0]);
    }

    private static string[] TagNames(JsonNode? tags) => [.. tags!.AsArray().Select(t => t!["name"]!.GetValue<string>())];

    private static async Task<JsonArray> ListAsync(HttpClient person, string query)
        => (await person.GetFromJsonAsync<JsonNode>($"/api/recordings{query}"))!["rows"]!.AsArray();
}
