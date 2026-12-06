using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Tests.Recordings;

namespace ScribeWorks.WebApi.Tests.Sharing;

// The one read rule (C4), through GET /api/recordings/{id} and POST .../hide.
[TestFixture]
public class AccessRuleTests : RecordingsFixture
{
    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.AddSingleton<RecordingShareInsertCollisionHarness>();
        services.AddSingleton<RecordingShareInsertCollisionInterceptor>();
        services.ConfigureDbContext<AppDbContext>((provider, options) =>
            options.AddInterceptors(provider.GetRequiredService<RecordingShareInsertCollisionInterceptor>()));
    };

    [TearDown]
    public void ResetCollisionHarness() => Factory.Services.GetRequiredService<RecordingShareInsertCollisionHarness>().Reset();
    private async Task<(HttpClient Owner, Guid Id, HttpClient Viewer, Guid ViewerId)> SetUpAsync(string name)
    {
        var owner = ClientFor(await TestUsers.ApprovedAsync($"{name}-owner@example.test"));
        var viewerEmail = await TestUsers.ApprovedAsync($"{name}-viewer@example.test");
        return (owner, await CreateAsync(owner, NewRequest(name)), ClientFor(viewerEmail), await UserIdOfAsync(owner, viewerEmail));
    }

    // A visit through a server-wide link leaves a Link row; the owner turning it into a named share shows the visit.
    private static async Task<string?> VisitSeenByOwnerAsync(HttpClient owner, Guid id, Guid viewerId)
    {
        var view = await JsonOf(await ShareAsync(owner, id, viewerId));
        return view!["people"]!.AsArray().Single()!["openedLabel"]?.GetValue<string>();
    }

    [Test]
    public async Task Access_WhenSharedPerson_ShouldReturn200()
    {
        var (owner, id, viewer, viewerId) = await SetUpAsync("access-person");
        await ShareAsync(owner, id, viewerId);

        (await OpenAsViewerAsync(viewer, id)).StatusCode.ShouldBe(HttpStatusCode.OK);
        var label = (await JsonOf(await owner.GetAsync($"/api/recordings/{id}/sharing")))!["people"]![0]!["openedLabel"];
        label!.GetValue<string>().ShouldBe("opened it today");
    }

    [Test]
    public async Task Access_WhenServerScope_ShouldCreateLinkRowOnFirstOpen()
    {
        var (owner, id, viewer, viewerId) = await SetUpAsync("access-server");
        await SetLinkScopeAsync(owner, id, "server");

        (await OpenAsViewerAsync(viewer, id)).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await VisitSeenByOwnerAsync(owner, id, viewerId)).ShouldBe("opened it today");
    }

    [Test]
    public async Task Access_WhenServerScopeIsRevokedThenReopened_ShouldUnRevokeTheLinkRow()
    {
        var (owner, id, viewer, viewerId) = await SetUpAsync("access-reopen");
        await SetLinkScopeAsync(owner, id, "server");
        await OpenAsViewerAsync(viewer, id);
        await SetLinkScopeAsync(owner, id, "people");
        (await OpenAsViewerAsync(viewer, id)).StatusCode.ShouldBe(HttpStatusCode.NotFound);

        await SetLinkScopeAsync(owner, id, "server");
        (await OpenAsViewerAsync(viewer, id)).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await VisitSeenByOwnerAsync(owner, id, viewerId)).ShouldBe("opened it today");
    }

    [Test]
    public async Task Access_WhenStranger_ShouldReturn404()
    {
        var (_, id, stranger, _) = await SetUpAsync("access-stranger");

        var response = await OpenAsViewerAsync(stranger, id);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("not_found");
        (await OpenAsViewerAsync(stranger, Guid.NewGuid())).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Access_WhenRecordingDeleted_ShouldReturn404ForViewers()
    {
        var (owner, id, viewer, viewerId) = await SetUpAsync("access-deleted");
        await ShareAsync(owner, id, viewerId);
        (await owner.DeleteAsync($"/api/recordings/{id}")).EnsureSuccessStatusCode();

        (await OpenAsViewerAsync(viewer, id)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Access_WhenPending_ShouldReturn403Pending()
    {
        var (owner, id, _, _) = await SetUpAsync("access-pending");
        using var pending = ClientFor(await TestUsers.PendingAsync("access-pending-p@example.test"));
        await SetLinkScopeAsync(owner, id, "server");

        var response = await OpenAsViewerAsync(pending, id);

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("pending_approval");
    }

    [Test]
    public async Task Hide_ShouldSetHiddenAndOpenShouldClearIt()
    {
        var (owner, id, viewer, viewerId) = await SetUpAsync("hide");
        await ShareAsync(owner, id, viewerId);

        (await HideAsync(viewer, id)).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await HideAsync(viewer, id)).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        // Hiding keeps the share: the viewer can still open it. Once the list reads shares, assert the row leaves
        // owner=others after hide and returns after this open.
        (await OpenAsViewerAsync(viewer, id)).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Hide_WhenOwnerOrStrangerOrNoRow_ShouldReturn404()
    {
        var (owner, id, viewer, _) = await SetUpAsync("hide-404");
        await SetLinkScopeAsync(owner, id, "server");

        (await HideAsync(owner, id)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await HideAsync(viewer, id)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await HideAsync(viewer, Guid.NewGuid())).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Access_WhenOwnerDisabled_ShouldStillReturn200()
    {
        var (owner, id, viewer, viewerId) = await SetUpAsync("access-disabled");
        await ShareAsync(owner, id, viewerId);
        var ownerId = await UserIdOfAsync(viewer, "access-disabled-owner@example.test");
        (await Client.PostAsync($"/api/admin/people/{ownerId}/reject", null)).EnsureSuccessStatusCode();

        (await OpenAsViewerAsync(viewer, id)).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Access_WhenPersonRemovedThenServerScope_ShouldVisitAsLinkAndAllowHide()
    {
        var (owner, id, viewer, viewerId) = await SetUpAsync("access-removed");
        await ShareAsync(owner, id, viewerId);
        await owner.DeleteAsync($"/api/recordings/{id}/sharing/people/{viewerId}");
        await SetLinkScopeAsync(owner, id, "server");

        (await OpenAsViewerAsync(viewer, id)).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await HideAsync(viewer, id)).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        // The row is a Link row now: back to people revokes it.
        await SetLinkScopeAsync(owner, id, "people");
        (await OpenAsViewerAsync(viewer, id)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Access_WhenFirstOpensAreSimultaneous_ShouldAllReturn200()
    {
        var (owner, id, viewer, _) = await SetUpAsync("access-race");
        await SetLinkScopeAsync(owner, id, "server");

        var responses = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => OpenAsViewerAsync(viewer, id)));

        responses.ShouldAllBe(r => r.StatusCode == HttpStatusCode.OK);
    }

    [Test]
    public async Task Access_WhenShareInsertCollides_ShouldReturn200WithOneRow()
    {
        var (owner, id, viewer, viewerId) = await SetUpAsync("access-collision");
        await SetLinkScopeAsync(owner, id, "server");

        var visitNow = Clock.GetUtcNow();
        var seededId = Guid.NewGuid();
        var seededAt = visitNow.AddDays(-30);
        var harness = Factory.Services.GetRequiredService<RecordingShareInsertCollisionHarness>();
        harness.RecordingId = id;
        harness.UserId = viewerId;
        harness.SeededShareId = seededId;
        harness.SeededCreatedAt = seededAt;
        harness.SeededLastOpenedAt = visitNow.AddDays(-10);
        harness.SeededHiddenAt = visitNow.AddDays(-3);

        (await OpenAsViewerAsync(viewer, id)).StatusCode.ShouldBe(HttpStatusCode.OK);

        harness.Fired.ShouldBeTrue();
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var share = await db.RecordingShares.SingleAsync(s => s.RecordingId == id && s.UserId == viewerId);
        share.Id.ShouldBe(seededId);
        share.CreatedAt.ShouldBe(seededAt);
        share.LastOpenedAt.ShouldBe(visitNow);
        share.HiddenAt.ShouldBeNull();
    }
}
