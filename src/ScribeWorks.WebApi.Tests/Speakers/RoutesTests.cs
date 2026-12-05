using System.Net;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Speakers;

// Every K3 route's status codes and reply shape, against the stubs. Each wave-1 task replaces a stub and keeps these green.
[TestFixture]
public class RoutesTests : SpeakerJobsFixture
{
    private static readonly Guid SomeSpeaker = Guid.Parse("11111111-1111-1111-1111-111111111111");

    private static readonly K3Route[] EditRoutes =
    [
        new("rename", HttpMethod.Patch, "/api/recordings/{id}/speakers/{speakerId}", new { name = "Mara Okafor" }, new { name = "" }),
        new("merge", HttpMethod.Post, "/api/recordings/{id}/speakers/{speakerId}/merge", new { intoSpeakerId = SomeSpeaker }, new { }),
        new("unmerge", HttpMethod.Post, "/api/recordings/{id}/speakers/{speakerId}/unmerge"),
        new("move", HttpMethod.Post, "/api/recordings/{id}/segments/move", new { indexes = new[] { 0 }, toSpeakerId = (Guid?)null }, new { indexes = Array.Empty<int>() }),
        new("split", HttpMethod.Post, "/api/recordings/{id}/segments/{index}/split", new { atChar = 6, toSpeakerId = (Guid?)null }, new { atChar = -1 }),
        new("identify", HttpMethod.Post, "/api/recordings/{id}/speakers/identify", new { keepFixes = true, expectedSpeakers = (int?)null }, new { }),
    ];

    private static readonly K3Route[] AllRoutes = [.. EditRoutes, new("names", HttpMethod.Get, "/api/speaker-names?q=le")];

    private static IEnumerable<K3Route> Routes() => AllRoutes;

    private static IEnumerable<K3Route> RecordingRoutes() => EditRoutes;

    private static IEnumerable<K3Route> RoutesWithABody() => EditRoutes.Where(r => r.InvalidBody != null);

    [TestCaseSource(nameof(Routes))]
    public async Task EveryK3Route_WhenSignedOut_ShouldBe401(K3Route route)
    {
        using var request = route.Request(Guid.NewGuid(), SomeSpeaker, route.Body);

        var response = await AnonymousClient.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [TestCaseSource(nameof(Routes))]
    public async Task EveryK3Route_WhenPending_ShouldBe403(K3Route route)
    {
        using var pending = ClientFor(await TestUsers.PendingAsync("speakers-routes-pending@example.test"));
        using var request = route.Request(Guid.NewGuid(), SomeSpeaker, route.Body);

        var response = await pending.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [TestCaseSource(nameof(RecordingRoutes))]
    public async Task EveryRecordingRoute_WhenNotYours_ShouldBe404(K3Route route)
    {
        var id = await CreateAsync(Client, NewRequest($"routes-not-yours-{route.Name}"));
        await PutAudioAsync(Client, id, new byte[2048]);
        await WaitUntilIdleAsync(id);
        using var other = ClientFor(await TestUsers.ApprovedAsync("speakers-routes-other@example.test"));
        using var request = route.Request(id, SomeSpeaker, route.Body);

        var response = await other.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    // Identify is here too: a run that is already queued or running is a 409 speakers_busy for it as well.
    [TestCaseSource(nameof(RecordingRoutes))]
    public async Task EveryEditRoute_WhenBusy_ShouldBe409SpeakersBusy(K3Route route)
    {
        var id = await CreateAsync(Client, NewRequest($"routes-busy-{route.Name}"));
        await PutAudioAsync(Client, id, new byte[2048]);
        await WaitUntilIdleAsync(id);
        await SetStateAsync(id, SpeakersState.Running, 40);
        using var request = route.Request(id, SomeSpeaker, route.Body);

        var response = await Client.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("speakers_busy");
    }

    [TestCaseSource(nameof(RoutesWithABody))]
    public async Task EveryRouteWithABody_WhenBodyInvalid_ShouldBe400(K3Route route)
    {
        var id = await CreateAsync(Client, NewRequest($"routes-invalid-{route.Name}"));
        await PutAudioAsync(Client, id, new byte[2048]);
        await WaitUntilIdleAsync(id);
        using var request = route.Request(id, SomeSpeaker, route.InvalidBody);

        var response = await Client.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task Identify_ShouldReply202()
    {
        var id = await CreateAsync(Client, NewRequest("routes-identify"));
        await PutAudioAsync(Client, id, new byte[2048]);
        await WaitUntilIdleAsync(id);
        using var request = EditRoutes.Single(r => r.Name == "identify").Request(id, SomeSpeaker, new { keepFixes = false, expectedSpeakers = 3 });

        var response = await Client.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.Accepted);
        (await JsonOf(response))!["id"]!.GetValue<Guid>().ShouldBe(id);
    }

    [Test]
    public async Task Identify_WhenNoAudio_ShouldBe409NeedsAudio()
    {
        var id = await CreateAsync(Client, NewRequest("routes-identify-no-audio"));
        using var request = EditRoutes.Single(r => r.Name == "identify").Request(id, SomeSpeaker, new { keepFixes = true, expectedSpeakers = (int?)null });

        var response = await Client.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("needs_audio");
    }

    [TestCaseSource(nameof(RecordingRoutes))]
    public async Task EveryK3Reply_ShouldMatchTheRecordingPageGoldenShape(K3Route route)
    {
        var id = await CreateAsync(Client, NewRequest($"routes-shape-{route.Name}"));
        await PutAudioAsync(Client, id, new byte[2048]);
        await WaitUntilIdleAsync(id);
        // Two real speakers, so merge has a speaker to merge into and unmerge has a merge to undo.
        await SeedSpeakersAsync(id, (1, null, [0]), (2, null, [1]));
        var speakers = (await ReadSpeakersAsync(id)).Speakers;
        var first = speakers.Single(s => s.Number == 1).Id;
        var second = speakers.Single(s => s.Number == 2).Id;
        if (route.Name == "unmerge")
        {
            await SetMergedAsync(id, 1, 2);
        }

        var body = route.Name == "merge" ? new { intoSpeakerId = second } : route.Body;
        using var request = route.Request(id, first, body);

        var response = await Client.SendAsync(request);

        response.IsSuccessStatusCode.ShouldBeTrue($"{route.Name} replied {response.StatusCode}");
        ContractShape.AssertMatches(await JsonOf(response), "recordings/recording-page.json");
    }

    [Test]
    public async Task SpeakerNames_ShouldMatchTheGoldenShape()
    {
        using var me = ClientFor(await TestUsers.ApprovedAsync("speakers-routes-names@example.test"));
        string[] used = [.. Enumerable.Repeat("Lena Fischer", 6), .. Enumerable.Repeat("Mara Okafor", 4), "Dev Patel"];
        for (var i = 0; i < used.Length; i++)
        {
            var id = await CreateAsync(me, NewRequest($"routes-names-{i}"));
            await SeedSpeakersAsync(id, (1, used[i], [0]));
        }

        var response = await me.GetAsync("/api/speaker-names");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await JsonOf(response), "speakers/speaker-names.json");
    }

    [Test]
    public async Task Get_ShouldShowTheStoredStateAndProgress()
    {
        var id = await CreateAsync(Client, NewRequest("routes-state"));
        await PutAudioAsync(Client, id, new byte[2048]);
        await WaitUntilIdleAsync(id);

        await SetStateAsync(id, SpeakersState.Running, 40);
        var running = (await JsonOf(await Client.GetAsync($"/api/recordings/{id}")))!["speakers"]!;
        await SetStateAsync(id, SpeakersState.Failed, 0, "Nope.");
        var failed = (await JsonOf(await Client.GetAsync($"/api/recordings/{id}")))!["speakers"]!;

        running["state"]!.GetValue<string>().ShouldBe("running");
        running["progressPct"]!.GetValue<int>().ShouldBe(40);
        failed["state"]!.GetValue<string>().ShouldBe("failed");
        failed["progressPct"].ShouldBeNull();
    }
}
