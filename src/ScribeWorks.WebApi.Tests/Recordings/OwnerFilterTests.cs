using System.Net;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Recordings;

// The recordings list through its owner filter (C4): Mine, Shared with me and All.
[TestFixture]
public class OwnerFilterTests : RecordingsFixture
{
    private static async Task<JsonNode> ListAsync(HttpClient client, string query = "")
        => (await JsonOf(await client.GetAsync($"/api/recordings{query}")))!;

    private static JsonArray Rows(JsonNode page) => page["rows"]!.AsArray();

    private static int Count(JsonNode page, string name) => page["counts"]![name]!.GetValue<int>();

    [Test]
    public async Task List_Default_ShouldBeMineAsBefore()
    {
        using var owner = ClientFor(await TestUsers.ApprovedAsync("of-default-owner@example.test"));
        using var viewer = ClientFor(await TestUsers.ApprovedAsync("of-default-viewer@example.test"));
        var own = await CreateAsync(viewer, NewRequest("of-default-own"));
        var theirs = await CreateAsync(owner, NewRequest("of-default-theirs"));
        (await ShareAsync(owner, theirs, await UserIdOfAsync(owner, "of-default-viewer@example.test"))).EnsureSuccessStatusCode();

        var page = await ListAsync(viewer);

        page["owner"]!.GetValue<string>().ShouldBe("mine");
        Rows(page).Single()!["id"]!.GetValue<Guid>().ShouldBe(own);
        page["total"]!.GetValue<int>().ShouldBe(1);
        Count(page, "mine").ShouldBe(1);
        Count(page, "sharedWithMe").ShouldBe(1);
        Count(page, "all").ShouldBe(2);
    }

    [Test]
    public async Task List_WhenOthers_ShouldShowOwnerAndSharedLabel()
    {
        using var owner = ClientFor(await TestUsers.ApprovedAsync("of-others-owner@example.test"));
        using var viewer = ClientFor(await TestUsers.ApprovedAsync("of-others-viewer@example.test"));
        var id = await CreateAsync(owner, NewRequest("of-others"));
        (await ShareAsync(owner, id, await UserIdOfAsync(owner, "of-others-viewer@example.test"))).EnsureSuccessStatusCode();

        var page = await ListAsync(viewer, "?owner=others");

        ContractShape.AssertMatches(page, "recordings/recordings-page.json");
        page["owner"]!.GetValue<string>().ShouldBe("others");
        var row = Rows(page).Single()!;
        row["id"]!.GetValue<Guid>().ShouldBe(id);
        row["ownerName"]!.GetValue<string>().ShouldBe("of-others-owner");
        row["access"]!.GetValue<string>().ShouldBe("view");
        row["sharedLabel"]!.GetValue<string>().ShouldBe("2 Jan · with you");
        row["sharingLabel"].ShouldBeNull();
        row["phoneName"].ShouldBeNull();
    }

    [Test]
    public async Task List_WhenAll_ShouldMixAndCount()
    {
        using var owner = ClientFor(await TestUsers.ApprovedAsync("of-all-owner@example.test"));
        using var viewer = ClientFor(await TestUsers.ApprovedAsync("of-all-viewer@example.test"));
        var own = await CreateAsync(viewer, NewRequest("of-all-own", "mic", "Mine", phoneName: null));
        var theirs = await CreateAsync(owner, NewRequest("of-all-theirs", "plaud", "Theirs"));
        (await ShareAsync(owner, theirs, await UserIdOfAsync(owner, "of-all-viewer@example.test"))).EnsureSuccessStatusCode();

        var page = await ListAsync(viewer, "?owner=all");

        Rows(page).Select(r => r!["id"]!.GetValue<Guid>()).ShouldBe([own, theirs], ignoreOrder: true);
        Count(page, "mine").ShouldBe(1);
        Count(page, "sharedWithMe").ShouldBe(1);
        Count(page, "all").ShouldBe(2);
        page["total"]!.GetValue<int>().ShouldBe(2);
        page["totalDurationMs"]!.GetValue<long>().ShouldBe(2 * 3_723_000);
        page["sources"]!.AsArray().Count.ShouldBe(2);
        Rows(page).Single(r => r!["id"]!.GetValue<Guid>() == own)!["access"]!.GetValue<string>().ShouldBe("owner");
    }

    [Test]
    public async Task List_WhenFiltersAndOthers_ShouldFilterRowsButNotCounts()
    {
        using var owner = ClientFor(await TestUsers.ApprovedAsync("of-filter-owner@example.test"));
        using var viewer = ClientFor(await TestUsers.ApprovedAsync("of-filter-viewer@example.test"));
        var viewerId = await UserIdOfAsync(owner, "of-filter-viewer@example.test");
        var plaud = await CreateAsync(owner, NewRequest("of-filter-a", "plaud", "Weekly Sync"));
        var mic = await CreateAsync(owner, NewRequest("of-filter-b", "mic", "Shopping", phoneName: null));
        await ShareAsync(owner, plaud, viewerId);
        await ShareAsync(owner, mic, viewerId);

        var bySource = await ListAsync(viewer, "?owner=others&source=mic");
        var byQuery = await ListAsync(viewer, "?owner=others&q=weekly");

        Rows(bySource).Single()!["id"]!.GetValue<Guid>().ShouldBe(mic);
        Rows(byQuery).Single()!["id"]!.GetValue<Guid>().ShouldBe(plaud);
        Count(bySource, "sharedWithMe").ShouldBe(2);
        Count(byQuery, "all").ShouldBe(2);
        bySource["sources"]!.AsArray().Count.ShouldBe(2);
    }

    [Test]
    public async Task List_WhenShareRevoked_ShouldDropRow()
    {
        using var owner = ClientFor(await TestUsers.ApprovedAsync("of-revoke-owner@example.test"));
        using var viewer = ClientFor(await TestUsers.ApprovedAsync("of-revoke-viewer@example.test"));
        var viewerId = await UserIdOfAsync(owner, "of-revoke-viewer@example.test");
        var id = await CreateAsync(owner, NewRequest("of-revoke"));
        await ShareAsync(owner, id, viewerId);
        Rows(await ListAsync(viewer, "?owner=others")).Count.ShouldBe(1);

        (await owner.DeleteAsync($"/api/recordings/{id}/sharing/people/{viewerId}")).EnsureSuccessStatusCode();

        var page = await ListAsync(viewer, "?owner=all");
        Rows(page).ShouldBeEmpty();
        Count(page, "sharedWithMe").ShouldBe(0);
        page["isEmpty"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task List_WhenRecordingDeleted_ShouldDropRowForViewer()
    {
        using var owner = ClientFor(await TestUsers.ApprovedAsync("of-deleted-owner@example.test"));
        using var viewer = ClientFor(await TestUsers.ApprovedAsync("of-deleted-viewer@example.test"));
        var id = await CreateAsync(owner, NewRequest("of-deleted"));
        await ShareAsync(owner, id, await UserIdOfAsync(owner, "of-deleted-viewer@example.test"));
        Rows(await ListAsync(viewer, "?owner=others")).Count.ShouldBe(1);

        (await owner.DeleteAsync($"/api/recordings/{id}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var page = await ListAsync(viewer, "?owner=others");
        Rows(page).ShouldBeEmpty();
        Count(page, "sharedWithMe").ShouldBe(0);
    }

    [Test]
    public async Task List_WhenOwnRecordingShared_ShouldSaySharedTwo()
    {
        using var owner = ClientFor(await TestUsers.ApprovedAsync("of-two-owner@example.test"));
        await TestUsers.ApprovedAsync("of-two-a@example.test");
        await TestUsers.ApprovedAsync("of-two-b@example.test");
        var id = await CreateAsync(owner, NewRequest("of-two"));
        await ShareAsync(owner, id, await UserIdOfAsync(owner, "of-two-a@example.test"), await UserIdOfAsync(owner, "of-two-b@example.test"));

        var row = Rows(await ListAsync(owner)).Single()!;

        row["sharingLabel"]!.GetValue<string>().ShouldBe("Shared · 2");
        row["sharedLabel"].ShouldBeNull();
        (await SetLinkScopeAsync(owner, id, "server")).EnsureSuccessStatusCode();
        Rows(await ListAsync(owner)).Single()!["sharingLabel"]!.GetValue<string>().ShouldBe("Link");
    }

    [Test]
    public async Task List_WhenOnlySharedWithMe_ShouldNotBeEmpty()
    {
        using var owner = ClientFor(await TestUsers.ApprovedAsync("of-notempty-owner@example.test"));
        using var viewer = ClientFor(await TestUsers.ApprovedAsync("of-notempty-viewer@example.test"));
        var id = await CreateAsync(owner, NewRequest("of-notempty"));
        await ShareAsync(owner, id, await UserIdOfAsync(owner, "of-notempty-viewer@example.test"));

        var page = await ListAsync(viewer);

        Rows(page).ShouldBeEmpty();
        page["isEmpty"]!.GetValue<bool>().ShouldBeFalse();
    }

    [Test]
    public async Task List_WhenViewerHidesAndReopens_ShouldDropThenRestoreRow()
    {
        using var owner = ClientFor(await TestUsers.ApprovedAsync("of-hide-owner@example.test"));
        using var viewer = ClientFor(await TestUsers.ApprovedAsync("of-hide-viewer@example.test"));
        var id = await CreateAsync(owner, NewRequest("of-hide"));
        await ShareAsync(owner, id, await UserIdOfAsync(owner, "of-hide-viewer@example.test"));

        (await HideAsync(viewer, id)).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        Rows(await ListAsync(viewer, "?owner=others")).ShouldBeEmpty();
        Rows(await ListAsync(viewer, "?owner=all")).ShouldBeEmpty();
        Count(await ListAsync(viewer, "?owner=others"), "sharedWithMe").ShouldBe(0);
        (await OpenAsViewerAsync(viewer, id)).StatusCode.ShouldBe(HttpStatusCode.OK);
        Rows(await ListAsync(viewer, "?owner=others")).Single()!["id"]!.GetValue<Guid>().ShouldBe(id);
        Rows(await ListAsync(viewer, "?owner=all")).Count.ShouldBe(1);
    }

    [Test]
    public async Task List_WhenServerLink_ShouldShowAsLinkRowOnlyAfterFirstOpen()
    {
        using var owner = ClientFor(await TestUsers.ApprovedAsync("of-link-owner@example.test"));
        using var viewer = ClientFor(await TestUsers.ApprovedAsync("of-link-viewer@example.test"));
        var id = await CreateAsync(owner, NewRequest("of-link"));
        (await SetLinkScopeAsync(owner, id, "server")).EnsureSuccessStatusCode();

        var before = await ListAsync(viewer, "?owner=others");
        Rows(before).ShouldBeEmpty();
        Count(before, "sharedWithMe").ShouldBe(0);
        before["isEmpty"]!.GetValue<bool>().ShouldBeTrue();

        (await OpenAsViewerAsync(viewer, id)).StatusCode.ShouldBe(HttpStatusCode.OK);

        var after = await ListAsync(viewer, "?owner=others");
        var row = Rows(after).Single()!;
        row["id"]!.GetValue<Guid>().ShouldBe(id);
        row["access"]!.GetValue<string>().ShouldBe("link");
        row["sharedLabel"]!.GetValue<string>().ShouldBe("Link · 2 Jan");
        row["sharingLabel"].ShouldBeNull();
        Count(after, "sharedWithMe").ShouldBe(1);
    }
}
