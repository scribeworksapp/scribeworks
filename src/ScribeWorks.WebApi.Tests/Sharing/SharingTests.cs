using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.Recordings;

namespace ScribeWorks.WebApi.Tests.Sharing;

[TestFixture]
public class SharingTests : RecordingsFixture
{
    private async Task<(HttpClient Owner, Guid Id)> OwnerWithRecordingAsync(string name)
    {
        var owner = ClientFor(await TestUsers.ApprovedAsync($"{name}-owner@example.test"));
        return (owner, await CreateAsync(owner, NewRequest(name)));
    }

    private async Task<(HttpClient Client, Guid UserId)> PersonAsync(HttpClient asker, string email)
    {
        await TestUsers.ApprovedAsync(email);
        return (ClientFor(email), await UserIdOfAsync(asker, email));
    }

    private static string[] EmailsOf(JsonNode? view) => [.. view!["people"]!.AsArray().Select(p => p!["email"]!.GetValue<string>())];

    [Test]
    public async Task Share_WhenAddingApprovedPerson_ShouldListThemAsCanView()
    {
        var (owner, id) = await OwnerWithRecordingAsync("share-add");
        var (_, mia) = await PersonAsync(owner, "share-add-mia@example.test");

        var response = await ShareAsync(owner, id, mia);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = await JsonOf(response);
        var person = view!["people"]!.AsArray().Single()!;
        person["userId"]!.GetValue<Guid>().ShouldBe(mia);
        person["level"]!.GetValue<string>().ShouldBe("view");
        person["addedLabel"]!.GetValue<string>().ShouldStartWith("added ");
        person["openedLabel"].ShouldBeNull();
        view["linkScope"]!.GetValue<string>().ShouldBe("people");
        view["publicLinksEnabled"]!.GetValue<bool>().ShouldBeFalse();
    }

    [Test]
    public async Task Share_WhenAddingSelfOrPending_ShouldReturn400InvalidPerson()
    {
        var (owner, id) = await OwnerWithRecordingAsync("share-bad");
        await TestUsers.PendingAsync("share-bad-pending@example.test");
        var admin = Client;
        var pendingId = (await admin.GetFromJsonAsync<JsonNode>("/api/admin/people"))!["people"]!.AsArray()
            .Single(p => p!["email"]!.GetValue<string>() == "share-bad-pending@example.test")!["id"]!.GetValue<Guid>();
        var myId = await UserIdOfAsync(Client, "share-bad-owner@example.test");

        foreach (var bad in new[] { pendingId, myId, Guid.NewGuid() })
        {
            var response = await ShareAsync(owner, id, bad);

            response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
            (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("invalid_person");
        }
    }

    [Test]
    public async Task Remove_ShouldDropThemFromPeople()
    {
        var (owner, id) = await OwnerWithRecordingAsync("remove");
        var (viewer, mia) = await PersonAsync(owner, "remove-mia@example.test");
        await ShareAsync(owner, id, mia);

        var response = await owner.DeleteAsync($"/api/recordings/{id}/sharing/people/{mia}");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await JsonOf(response))!["people"]!.AsArray().ShouldBeEmpty();
        (await OpenAsViewerAsync(viewer, id)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Remove_WhenNotShared_ShouldReturnView()
    {
        var (owner, id) = await OwnerWithRecordingAsync("remove-none");
        var (_, mia) = await PersonAsync(owner, "remove-none-mia@example.test");

        var response = await owner.DeleteAsync($"/api/recordings/{id}/sharing/people/{mia}");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await JsonOf(response))!["people"]!.AsArray().ShouldBeEmpty();
    }

    [Test]
    public async Task Link_WhenServer_ShouldSayServer()
    {
        var (owner, id) = await OwnerWithRecordingAsync("link-server");

        var response = await SetLinkScopeAsync(owner, id, "server");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await JsonOf(response))!["linkScope"]!.GetValue<string>().ShouldBe("server");
        (await JsonOf(await owner.GetAsync($"/api/recordings/{id}/sharing")))!["linkScope"]!.GetValue<string>().ShouldBe("server");
    }

    [Test]
    public async Task Link_WhenPublic_ShouldReturn400PublicLinksOff()
    {
        var (owner, id) = await OwnerWithRecordingAsync("link-public");

        var response = await SetLinkScopeAsync(owner, id, "public");

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("public_links_off");
    }

    [Test]
    public async Task Link_WhenUnknownScope_ShouldReturn400BadScope()
    {
        var (owner, id) = await OwnerWithRecordingAsync("link-bogus");

        var response = await SetLinkScopeAsync(owner, id, "everyone");

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("bad_scope");
    }

    [Test]
    public async Task Link_WhenBackToPeople_ShouldRevokeLinkSharesAndKeepPersonShares()
    {
        var (owner, id) = await OwnerWithRecordingAsync("link-back");
        var (named, namedId) = await PersonAsync(owner, "link-back-named@example.test");
        var (visitor, _) = await PersonAsync(owner, "link-back-visitor@example.test");
        await ShareAsync(owner, id, namedId);
        await SetLinkScopeAsync(owner, id, "server");
        (await OpenAsViewerAsync(visitor, id)).StatusCode.ShouldBe(HttpStatusCode.OK);

        var response = await SetLinkScopeAsync(owner, id, "people");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        EmailsOf(await JsonOf(response)).ShouldBe(["link-back-named@example.test"]);
        (await OpenAsViewerAsync(visitor, id)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await OpenAsViewerAsync(named, id)).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task StopSharing_ShouldRevokeAllAndScopePeople()
    {
        var (owner, id) = await OwnerWithRecordingAsync("stop");
        var (named, namedId) = await PersonAsync(owner, "stop-named@example.test");
        var (visitor, _) = await PersonAsync(owner, "stop-visitor@example.test");
        await ShareAsync(owner, id, namedId);
        await SetLinkScopeAsync(owner, id, "server");
        await OpenAsViewerAsync(visitor, id);

        var response = await owner.DeleteAsync($"/api/recordings/{id}/sharing");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = await JsonOf(response);
        view!["linkScope"]!.GetValue<string>().ShouldBe("people");
        view["people"]!.AsArray().ShouldBeEmpty();
        (await OpenAsViewerAsync(named, id)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await OpenAsViewerAsync(visitor, id)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Sharing_WhenNotOwner_ShouldReturn404()
    {
        var (owner, id) = await OwnerWithRecordingAsync("not-owner");
        var (viewer, viewerId) = await PersonAsync(owner, "not-owner-viewer@example.test");
        await ShareAsync(owner, id, viewerId);
        var deleted = await CreateAsync(owner, NewRequest("not-owner-deleted"));
        (await owner.DeleteAsync($"/api/recordings/{deleted}")).EnsureSuccessStatusCode();

        var responses = new[]
        {
            await viewer.GetAsync($"/api/recordings/{id}/sharing"),
            await ShareAsync(viewer, id, viewerId),
            await viewer.DeleteAsync($"/api/recordings/{id}/sharing/people/{viewerId}"),
            await SetLinkScopeAsync(viewer, id, "server"),
            await viewer.DeleteAsync($"/api/recordings/{id}/sharing"),
            await owner.GetAsync($"/api/recordings/{deleted}/sharing"),
            await owner.GetAsync($"/api/recordings/{Guid.NewGuid()}/sharing"),
        };

        responses.ShouldAllBe(r => r.StatusCode == HttpStatusCode.NotFound);
        (await JsonOf(responses[0]))!["error"]!.GetValue<string>().ShouldBe("not_found");
    }

    [Test]
    public async Task Share_WhenReAddingRevoked_ShouldUnRevoke()
    {
        var (owner, id) = await OwnerWithRecordingAsync("readd");
        var (viewer, mia) = await PersonAsync(owner, "readd-mia@example.test");
        await ShareAsync(owner, id, mia);
        await owner.DeleteAsync($"/api/recordings/{id}/sharing/people/{mia}");

        var response = await ShareAsync(owner, id, mia);

        EmailsOf(await JsonOf(response)).ShouldBe(["readd-mia@example.test"]);
        (await OpenAsViewerAsync(viewer, id)).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Share_WhenAddingLinkVisitor_ShouldBecomePersonAndSurviveBackToPeople()
    {
        var (owner, id) = await OwnerWithRecordingAsync("visitor");
        var (visitor, visitorId) = await PersonAsync(owner, "visitor-v@example.test");
        await SetLinkScopeAsync(owner, id, "server");
        await OpenAsViewerAsync(visitor, id);
        EmailsOf(await JsonOf(await owner.GetAsync($"/api/recordings/{id}/sharing"))).ShouldBeEmpty();

        var added = await ShareAsync(owner, id, visitorId);
        var back = await SetLinkScopeAsync(owner, id, "people");

        var person = (await JsonOf(added))!["people"]!.AsArray().Single()!;
        person["openedLabel"]!.GetValue<string>().ShouldBe("opened it today");
        EmailsOf(await JsonOf(back)).ShouldBe(["visitor-v@example.test"]);
        (await OpenAsViewerAsync(visitor, id)).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Share_WhenAddingTwice_ShouldListOnce()
    {
        var (owner, id) = await OwnerWithRecordingAsync("twice");
        var (_, mia) = await PersonAsync(owner, "twice-mia@example.test");

        await ShareAsync(owner, id, mia, mia);
        var response = await ShareAsync(owner, id, mia);

        (await JsonOf(response))!["people"]!.AsArray().Count.ShouldBe(1);
    }
}
