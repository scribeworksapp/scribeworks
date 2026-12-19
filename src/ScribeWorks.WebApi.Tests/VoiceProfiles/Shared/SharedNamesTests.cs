using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Shared;
using ScribeWorks.WebApi.Tests.Speakers;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Shared;

// Where a person has been named in colleagues' recordings, and taking the name off. The service has no route yet, so these tests
// resolve ISharedNames from the app's services and use the recording API for the viewing side. Every test uses people of its own.
[TestFixture]
public class SharedNamesTests : VoiceFixture
{
    private static readonly float[] Print = [0.6f, 0.8f, 0f];

    private readonly RecordingLiveEvents _live = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices?.Invoke(services);
        services.RemoveAll<ILiveEvents>();
        services.AddSingleton<ILiveEvents>(_live);
    };

    private sealed record Setup(string Tag, string LenaEmail, Guid Lena, HttpClient LenaClient);

    private async Task<Setup> SetUpAsync(string tag)
    {
        tag += Guid.NewGuid().ToString("N")[..6];
        var email = await TestUsers.ApprovedAsync($"lena-{tag}@example.test");
        await Voice.SeedSharedProfileAsync(email, Print, SpeakerModels.EMBEDDING_SHA);
        return new Setup(tag, email, await Voice.ReadUserIdAsync(email), ClientFor(email));
    }

    private async Task<HttpClient> OwnerAsync(Setup s, string name) => ClientFor(await TestUsers.ApprovedAsync($"{name}-{s.Tag}@example.test"));

    // A recording of the owner's where Lena is matched on speaker 2 (speaker 1 is the owner's own, 3 is unnamed).
    private async Task<Guid> NamedAsync(Setup s, HttpClient owner, string title, DateTimeOffset? recordedAt = null)
    {
        var request = NewRequest($"names-{Guid.NewGuid():N}", title: title);
        var id = await CreateAsync(owner, recordedAt is { } at ? request with { RecordedAt = at } : request);
        await SeedSpeakersAsync(id, (1, "Owner", [0]), (2, null, [1]), (3, null, [2]));
        await Voice.SetColleagueMatchAsync(id, 2, s.LenaEmail);
        return id;
    }

    private async Task<SharedNamedView?> ViewAsync(Guid userId)
    {
        using var scope = Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<ISharedNames>().NamedAsync(userId);
    }

    private async Task RemoveAsync(Guid userId)
    {
        using var scope = Factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<ISharedNames>().RemoveAsync(userId);
    }

    // The own consent is 2 Jan (the clock when the profile is seeded); these add shared signatures and a stop on later days.
    private async Task SignSharedAsync(Guid userId, DateTimeOffset at)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var id = Guid.NewGuid();
        db.VoiceEvents.Add(new VoiceEvent { Id = id, UserId = userId, Kind = VoiceEventKind.SharedConsented, At = at, Client = "web", SharedVersion = "shared-test", SharedHash = new string('0', 64) });
        (await db.VoiceProfiles.SingleAsync(p => p.UserId == userId)).SharedConsentId = id;
        await db.SaveChangesAsync();
    }

    private async Task StopSharedAsync(Guid userId, DateTimeOffset at)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.VoiceEvents.Add(new VoiceEvent { Id = Guid.NewGuid(), UserId = userId, Kind = VoiceEventKind.SharedStopped, At = at, Client = "web" });
        (await db.VoiceProfiles.SingleAsync(p => p.UserId == userId)).SharedConsentId = null;
        await db.SaveChangesAsync();
    }

    private async Task<int> ShareRowsAsync(params Guid[] recordings)
    {
        using var scope = Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().RecordingShares.CountAsync(r => recordings.Contains(r.RecordingId));
    }

    [Test]
    public async Task NamedAsync_WhenNobodyNamedThem_ShouldBeNull()
    {
        var s = await SetUpAsync("none");

        (await ViewAsync(s.Lena)).ShouldBeNull();
    }

    [Test]
    public async Task NamedAsync_WhenOnceByOnePerson_ShouldUseSingularFormsAndNoneToOpen()
    {
        var s = await SetUpAsync("one");
        await NamedAsync(s, await OwnerAsync(s, "sam"), "Sam's weekly");

        var view = await ViewAsync(s.Lena);

        view.ShouldNotBeNull();
        view.Label.ShouldBe("Named in 1 colleague's recording");
        view.DetailLabel.ShouldBe("Made by 1 person since 2 Jan 2026. You can't open it.");
        view.RemoveLabel.ShouldBe("Also take my name off the recording where my voice was matched");
        view.Recordings.ShouldBeEmpty();
    }

    [Test]
    public async Task NamedAsync_WhenManyRecordingsByFewPeople_ShouldCountRecordingsAndPeopleAndListWhatCanBeOpened()
    {
        var s = await SetUpAsync("many");
        var sam = await OwnerAsync(s, "sam");
        var mara = await OwnerAsync(s, "mara");
        var first = await NamedAsync(s, sam, "Design review", new DateTimeOffset(2026, 12, 1, 9, 0, 0, TimeSpan.Zero));
        var second = await NamedAsync(s, sam, "Planning", new DateTimeOffset(2026, 12, 3, 9, 0, 0, TimeSpan.Zero));
        await NamedAsync(s, mara, "Private one");
        (await ShareAsync(sam, first, s.Lena)).EnsureSuccessStatusCode();
        (await ShareAsync(sam, second, s.Lena)).EnsureSuccessStatusCode();

        var view = await ViewAsync(s.Lena);

        view!.Label.ShouldBe("Named in 3 colleagues' recordings");
        view.DetailLabel.ShouldBe("Made by 2 people since 2 Jan 2026. You can open 2 of them:");
        view.RemoveLabel.ShouldBe("Also take my name off the 3 recordings where my voice was matched");
        view.Recordings.Select(r => r.Title).ShouldBe(["Planning", "Design review"]);
        view.Recordings.Select(r => r.Id).ShouldBe([second, first]);
    }

    [Test]
    public async Task NamedAsync_WhenTwoSpeakersOfOneRecordingAreTheirs_ShouldCountTheRecordingOnce()
    {
        var s = await SetUpAsync("twice");
        var id = await NamedAsync(s, await OwnerAsync(s, "sam"), "Twice");
        await Voice.SetColleagueMatchAsync(id, 3, s.LenaEmail);

        (await ViewAsync(s.Lena))!.Label.ShouldBe("Named in 1 colleague's recording");
    }

    [Test]
    public async Task NamedAsync_WhenMoreThanTenCanBeOpened_ShouldListTheLatestTenAndSayHowMany()
    {
        var s = await SetUpAsync("ten");
        var sam = await OwnerAsync(s, "sam");
        var ids = new List<Guid>();
        for (var i = 0; i < 12; i++)
        {
            var id = await NamedAsync(s, sam, $"Meeting {i:00}", new DateTimeOffset(2026, 11, 1 + i, 9, 0, 0, TimeSpan.Zero));
            (await ShareAsync(sam, id, s.Lena)).EnsureSuccessStatusCode();
            ids.Add(id);
        }

        var view = await ViewAsync(s.Lena);

        view!.DetailLabel.ShouldBe("Made by 1 person since 2 Jan 2026. You can open 12 of them. The latest 10:");
        view.Recordings.Select(r => r.Title).ShouldBe(Enumerable.Range(2, 10).Reverse().Select(i => $"Meeting {i:00}"));
    }

    [Test]
    public async Task NamedAsync_WhenOneRecordingCanBeOpened_ShouldSayYouCanOpenIt()
    {
        var s = await SetUpAsync("openit");
        var sam = await OwnerAsync(s, "sam");
        var id = await NamedAsync(s, sam, "Only one");
        (await ShareAsync(sam, id, s.Lena)).EnsureSuccessStatusCode();

        (await ViewAsync(s.Lena))!.DetailLabel.ShouldBe("Made by 1 person since 2 Jan 2026. You can open it:");
    }

    [Test]
    public async Task NamedAsync_WhenNoneCanBeOpenedAmongMany_ShouldSayTheyCantOpenAny()
    {
        var s = await SetUpAsync("noneof");
        var sam = await OwnerAsync(s, "sam");
        await NamedAsync(s, sam, "One");
        await NamedAsync(s, sam, "Two");

        (await ViewAsync(s.Lena))!.DetailLabel.ShouldBe("Made by 1 person since 2 Jan 2026. You can't open any of them.");
    }

    [Test]
    public async Task NamedAsync_WhenTheyOwnTheRecordingOrItIsDeleted_ShouldNotCountIt()
    {
        var s = await SetUpAsync("skip");
        await NamedAsync(s, s.LenaClient, "Lena's own");
        var sam = await OwnerAsync(s, "sam");
        var deleted = await NamedAsync(s, sam, "Deleted one");
        (await sam.DeleteAsync($"/api/recordings/{deleted}")).EnsureSuccessStatusCode();

        (await ViewAsync(s.Lena)).ShouldBeNull();
    }

    [Test]
    public async Task NamedAsync_WhenTheSpeakerIsMergedRemovedOrNotMatched_ShouldNotCountIt()
    {
        var s = await SetUpAsync("states");
        var sam = await OwnerAsync(s, "sam");
        var merged = await NamedAsync(s, sam, "Merged");
        await SetMergedAsync(merged, 2, 3);
        var removed = await NamedAsync(s, sam, "Removed");
        await SetRemovedAsync(removed, 2);
        var declined = await NamedAsync(s, sam, "Declined");
        await Voice.SetVoiceMatchAsync(declined, 2, VoiceMatch.Declined);
        var counted = await NamedAsync(s, sam, "Counted");

        var view = await ViewAsync(s.Lena);

        view!.Label.ShouldBe("Named in 1 colleague's recording");
        (await ReadSpeakersAsync(counted)).Speakers.Single(x => x.Number == 2).Name.ShouldNotBeNull();
    }

    [Test]
    public async Task NamedAsync_WhenOpenedByShareLinkRevokedOrHidden_ShouldListOnlyWhatTheRuleOpens()
    {
        var s = await SetUpAsync("rules");
        var sam = await OwnerAsync(s, "sam");
        var direct = await NamedAsync(s, sam, "Shared directly");
        var link = await NamedAsync(s, sam, "Server link");
        var revoked = await NamedAsync(s, sam, "Revoked share");
        var hidden = await NamedAsync(s, sam, "Hidden by Lena");
        var unshared = await NamedAsync(s, sam, "Secret roadmap");
        (await ShareAsync(sam, direct, s.Lena)).EnsureSuccessStatusCode();
        (await SetLinkScopeAsync(sam, link, "server")).EnsureSuccessStatusCode();
        (await ShareAsync(sam, revoked, s.Lena)).EnsureSuccessStatusCode();
        (await sam.DeleteAsync($"/api/recordings/{revoked}/sharing/people/{s.Lena}")).EnsureSuccessStatusCode();
        (await ShareAsync(sam, hidden, s.Lena)).EnsureSuccessStatusCode();
        (await s.LenaClient.PostAsync($"/api/recordings/{hidden}/hide", null)).EnsureSuccessStatusCode();

        var view = await ViewAsync(s.Lena);

        view!.Label.ShouldBe("Named in 5 colleagues' recordings");
        view.Recordings.Select(r => r.Id).ShouldBe([direct, link, hidden], ignoreOrder: true);
        JsonSerializer.Serialize(view).ShouldNotContain("Secret roadmap");
        JsonSerializer.Serialize(view).ShouldNotContain("Revoked share");
        unshared.ShouldNotBe(Guid.Empty);
    }

    [Test]
    public async Task NamedAsync_WhenTheyStoppedSharing_ShouldStillDateFromTheLatestSharedSignature()
    {
        var tag = Guid.NewGuid().ToString("N")[..6];
        var email = await TestUsers.ApprovedAsync($"lena-stopped-{tag}@example.test");
        await Voice.SeedSharedProfileAsync(email, Print, SpeakerModels.EMBEDDING_SHA);
        var lena = await Voice.ReadUserIdAsync(email);
        var s = new Setup(tag, email, lena, ClientFor(email));
        await NamedAsync(s, await OwnerAsync(s, "sam"), "Sam's weekly");
        await SignSharedAsync(lena, new DateTimeOffset(2026, 1, 5, 9, 0, 0, TimeSpan.Zero));
        await SignSharedAsync(lena, new DateTimeOffset(2026, 1, 15, 9, 0, 0, TimeSpan.Zero));
        await StopSharedAsync(lena, new DateTimeOffset(2026, 2, 1, 9, 0, 0, TimeSpan.Zero));

        (await ViewAsync(lena))!.DetailLabel.ShouldStartWith("Made by 1 person since 15 Jan 2026.");
    }

    [Test]
    public async Task NamedAsync_WhenCalled_ShouldWriteNoShareRowAndNoVisit()
    {
        var s = await SetUpAsync("nowrite");
        var sam = await OwnerAsync(s, "sam");
        var link = await NamedAsync(s, sam, "Server link");
        var direct = await NamedAsync(s, sam, "Direct");
        await SetLinkScopeAsync(sam, link, "server");
        await ShareAsync(sam, direct, s.Lena);
        var before = await ShareRowsAsync(link, direct);
        var sharing = await sam.GetStringAsync($"/api/recordings/{direct}/sharing");

        (await ViewAsync(s.Lena))!.Recordings.Count.ShouldBe(2);

        (await ShareRowsAsync(link, direct)).ShouldBe(before);
        (await sam.GetStringAsync($"/api/recordings/{direct}/sharing")).ShouldBe(sharing);
    }

    [Test]
    public async Task RemoveAsync_WhenCalled_ShouldTakeOnlyThisPersonsMatchesAndKeepHandTypedNames()
    {
        var s = await SetUpAsync("remove");
        var other = await SetUpAsync("remove-other");
        var sam = await OwnerAsync(s, "sam");
        var mine = await NamedAsync(s, sam, "Mine");
        var theirs = await NamedAsync(other, sam, "Theirs");
        var lenaName = (await ReadSpeakersAsync(mine)).Speakers.Single(x => x.Number == 2).Name!;
        var typed = await CreateAsync(sam, NewRequest($"names-{Guid.NewGuid():N}", title: "Typed by hand"));
        await SeedSpeakersAsync(typed, (1, "Owner", [0]), (2, null, [1]));
        var typedId = (await ReadSpeakersAsync(typed)).Speakers.Single(x => x.Number == 2).Id;
        (await sam.PatchAsJsonAsync($"/api/recordings/{typed}/speakers/{typedId}", new { name = lenaName })).EnsureSuccessStatusCode();

        await RemoveAsync(s.Lena);

        var matches = await Voice.ReadSpeakerMatchesAsync(mine);
        matches.Single(m => m.Number == 2).ShouldBe(new(2, null, VoiceMatch.None, null, null));
        (await Voice.ReadVoiceUserIdAsync(theirs, 2)).ShouldBe(other.Lena);
        (await ReadSpeakersAsync(theirs)).Speakers.Single(x => x.Number == 2).Name.ShouldNotBeNull();
        (await ReadSpeakersAsync(typed)).Speakers.Single(x => x.Number == 2).Name.ShouldBe(lenaName);
        (await ViewAsync(s.Lena)).ShouldBeNull();
    }

    [Test]
    public async Task RemoveAsync_WhenSeveralRecordingsShareAnOwner_ShouldTellEachOwnerOncePerRecording()
    {
        var s = await SetUpAsync("tell");
        var sam = await OwnerAsync(s, "sam");
        var mara = await OwnerAsync(s, "mara");
        var a = await NamedAsync(s, sam, "A");
        var b = await NamedAsync(s, sam, "B");
        var c = await NamedAsync(s, mara, "C");
        await Voice.SetColleagueMatchAsync(a, 3, s.LenaEmail);
        _live.Clear();

        await RemoveAsync(s.Lena);

        var samId = await Voice.ReadUserIdAsync($"sam-{s.Tag}@example.test");
        var maraId = await Voice.ReadUserIdAsync($"mara-{s.Tag}@example.test");
        var told = _live.Sent.Where(x => x.Event is RecordingChanged).Select(x => (x.UserId, ((RecordingChanged)x.Event).RecordingId)).ToList();
        told.ShouldBe([(samId, a), (samId, b), (maraId, c)], ignoreOrder: true);
    }

    [Test]
    public async Task RemoveAsync_WhenNothingIsMatched_ShouldTellNobody()
    {
        var s = await SetUpAsync("quiet");
        _live.Clear();

        await RemoveAsync(s.Lena);

        _live.Sent.ShouldBeEmpty();
    }

    // The query that writes nothing and ForReadAsync must say the same for every way a recording can be opened.
    [Test]
    public async Task OpenableBy_WhenCompared_ShouldAgreeWithTheRecordingApiForEveryCase()
    {
        var s = await SetUpAsync("agree");
        var sam = await OwnerAsync(s, "sam");
        var cases = new Dictionary<string, Guid>
        {
            ["owner"] = await NamedAsync(s, s.LenaClient, "Own"),
            ["direct"] = await NamedAsync(s, sam, "Direct"),
            ["link"] = await NamedAsync(s, sam, "Link"),
            ["revoked"] = await NamedAsync(s, sam, "Revoked"),
            ["revokedAndLink"] = await NamedAsync(s, sam, "Revoked with link"),
            ["hidden"] = await NamedAsync(s, sam, "Hidden"),
            ["deleted"] = await NamedAsync(s, sam, "Deleted"),
            ["deletedAndShared"] = await NamedAsync(s, sam, "Deleted but shared"),
            ["stranger"] = await NamedAsync(s, sam, "Stranger"),
        };
        await ShareAsync(sam, cases["direct"], s.Lena);
        await SetLinkScopeAsync(sam, cases["link"], "server");
        await ShareAsync(sam, cases["revoked"], s.Lena);
        await sam.DeleteAsync($"/api/recordings/{cases["revoked"]}/sharing/people/{s.Lena}");
        await ShareAsync(sam, cases["revokedAndLink"], s.Lena);
        await sam.DeleteAsync($"/api/recordings/{cases["revokedAndLink"]}/sharing/people/{s.Lena}");
        await SetLinkScopeAsync(sam, cases["revokedAndLink"], "server");
        await ShareAsync(sam, cases["hidden"], s.Lena);
        await s.LenaClient.PostAsync($"/api/recordings/{cases["hidden"]}/hide", null);
        await ShareAsync(sam, cases["deleted"], s.Lena);
        await sam.DeleteAsync($"/api/recordings/{cases["deleted"]}");
        await ShareAsync(sam, cases["deletedAndShared"], s.Lena);
        await SetLinkScopeAsync(sam, cases["deletedAndShared"], "server");
        await sam.DeleteAsync($"/api/recordings/{cases["deletedAndShared"]}");

        List<Guid> openable;
        using (var scope = Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var ids = cases.Values.ToList();
            openable = await RecordingAccess.OpenableBy(db, s.Lena).Where(r => ids.Contains(r.Id)).Select(r => r.Id).ToListAsync();
        }

        var viaApi = new List<Guid>();
        foreach (var (name, id) in cases)
        {
            var response = await s.LenaClient.GetAsync($"/api/recordings/{id}");
            response.StatusCode.ShouldBeOneOf([HttpStatusCode.OK, HttpStatusCode.NotFound], name);
            if (response.StatusCode == HttpStatusCode.OK)
            {
                viaApi.Add(id);
            }
        }

        openable.ShouldBe(viaApi, ignoreOrder: true);
        viaApi.ShouldContain(cases["owner"]);
        viaApi.ShouldContain(cases["direct"]);
        viaApi.ShouldContain(cases["link"]);
        viaApi.ShouldContain(cases["hidden"]);
        viaApi.ShouldContain(cases["revokedAndLink"]);
        viaApi.Count.ShouldBe(5);
    }
}
