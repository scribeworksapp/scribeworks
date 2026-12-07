using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Summaries;

namespace ScribeWorks.WebApi.Tests.Recordings;

// Who may open, play, download and change a recording once it is shared (C4, D5, D7, D14).
[TestFixture]
public class SharedAccessTests : RecordingsFixture
{
    // The owner (the admin) uploads a recording with audio and shares it with a new person; returns the id and that person's client.
    private async Task<(Guid Id, HttpClient Viewer)> SharedWithViewerAsync(string key)
    {
        var id = await CreateAsync(Client, NewRequest(key));
        (await PutAudioAsync(Client, id, [1, 2, 3])).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var email = $"{key}-viewer@example.test";
        await TestUsers.ApprovedAsync(email);
        var viewer = ClientFor(email);
        (await ShareAsync(Client, id, await UserIdOfAsync(Client, email))).EnsureSuccessStatusCode();
        return (id, viewer);
    }

    private async Task<HttpClient> StrangerAsync(string key)
    {
        var email = $"{key}-stranger@example.test";
        await TestUsers.ApprovedAsync(email);
        return ClientFor(email);
    }

    [Test]
    public async Task Get_WhenViewer_ShouldHidePhoneAndSaySharedLabel()
    {
        var (id, viewer) = await SharedWithViewerAsync("sa-hide");

        var body = await JsonOf(await viewer.GetAsync($"/api/recordings/{id}"));

        body!["access"]!.GetValue<string>().ShouldBe("viewer");
        body["phoneName"].ShouldBeNull();
        body["uploadedLabel"].ShouldBeNull();
        body["sharingLabel"].ShouldBeNull();
        body["sharedLabel"]!.GetValue<string>().ShouldBe("Shared 2 Jan");
    }

    [Test]
    public async Task Get_WhenViewer_ShouldNotOfferAudioDownload()
    {
        var (id, viewer) = await SharedWithViewerAsync("sa-nodl");

        var body = await JsonOf(await viewer.GetAsync($"/api/recordings/{id}"));

        body!["canDownloadAudio"]!.GetValue<bool>().ShouldBeFalse();
    }

    [Test]
    public async Task Get_WhenViewer_ShouldNotShowTheOwnersWebhooks()
    {
        var (id, viewer) = await SharedWithViewerAsync("sa-nowh");

        var body = await JsonOf(await viewer.GetAsync($"/api/recordings/{id}"));

        body!["webhooks"].ShouldBeNull();
    }

    [Test]
    public async Task PutWebhooks_WhenViewer_ShouldReturn404()
    {
        var (id, viewer) = await SharedWithViewerAsync("sa-putwh");

        var response = await viewer.PutAsJsonAsync($"/api/recordings/{id}/webhooks", new { send = false });

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Get_WhenOwner_ShouldSaySharingLabel()
    {
        var (id, _) = await SharedWithViewerAsync("sa-owner");

        var body = await JsonOf(await Client.GetAsync($"/api/recordings/{id}"));

        body!["access"]!.GetValue<string>().ShouldBe("owner");
        body["sharingLabel"]!.GetValue<string>().ShouldBe("Shared · 1");
        body["sharedLabel"].ShouldBeNull();
        body["canDownloadAudio"]!.GetValue<bool>().ShouldBeTrue();
        body["webhooks"]!["sendToWebhooks"]!.GetValue<bool>().ShouldBeTrue();
        body["phoneName"]!.GetValue<string>().ShouldBe("Pixel 9");
    }

    [Test]
    public async Task Get_WhenRevoked_ShouldReturn404()
    {
        var (id, viewer) = await SharedWithViewerAsync("sa-revoked");
        var viewerId = await UserIdOfAsync(Client, "sa-revoked-viewer@example.test");
        (await Client.DeleteAsync($"/api/recordings/{id}/sharing/people/{viewerId}")).EnsureSuccessStatusCode();

        var response = await viewer.GetAsync($"/api/recordings/{id}");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("not_found");
    }

    [Test]
    public async Task Get_WhenStranger_ShouldMatchUnknownId404()
    {
        var (id, _) = await SharedWithViewerAsync("sa-stranger");
        var stranger = await StrangerAsync("sa-stranger");

        var known = await stranger.GetAsync($"/api/recordings/{id}");
        var unknown = await stranger.GetAsync($"/api/recordings/{Guid.NewGuid()}");

        known.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        unknown.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await known.Content.ReadAsStringAsync()).ShouldBe(await unknown.Content.ReadAsStringAsync());
        (await JsonOf(unknown))!["error"]!.GetValue<string>().ShouldBe("not_found");
    }

    [Test]
    public async Task Audio_WhenViewerDownloads_ShouldReturn403OwnerOnly()
    {
        var (id, viewer) = await SharedWithViewerAsync("sa-403");

        var response = await viewer.GetAsync($"/api/recordings/{id}/audio?download=1");

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("owner_only");
    }

    [Test]
    public async Task Audio_WhenViewerStreams_ShouldReturn200()
    {
        var (id, viewer) = await SharedWithViewerAsync("sa-stream");

        var response = await viewer.GetAsync($"/api/recordings/{id}/audio");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await response.Content.ReadAsByteArrayAsync()).ShouldBe([1, 2, 3]);
    }

    [Test]
    public async Task Audio_WhenStrangerDownloads_ShouldReturn404()
    {
        var (id, _) = await SharedWithViewerAsync("sa-stranger-dl");
        var stranger = await StrangerAsync("sa-stranger-dl");

        var response = await stranger.GetAsync($"/api/recordings/{id}/audio?download=1");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("not_found");
    }

    [Test]
    public async Task Transcript_WhenViewer_ShouldReturn200()
    {
        var (id, viewer) = await SharedWithViewerAsync("sa-transcript");

        var response = await viewer.GetAsync($"/api/recordings/{id}/transcript?format=txt");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await response.Content.ReadAsStringAsync()).ShouldContain("Okay, let's start with the roadmap.");
    }

    [Test]
    public async Task Rename_WhenViewer_ShouldReturn404()
    {
        var (id, viewer) = await SharedWithViewerAsync("sa-rename");

        var response = await viewer.PatchAsJsonAsync($"/api/recordings/{id}", new RenameRecordingRequest("Mine now"));

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("not_found");
    }

    [Test]
    public async Task Delete_WhenViewer_ShouldReturn404()
    {
        var (id, viewer) = await SharedWithViewerAsync("sa-delete");

        var response = await viewer.DeleteAsync($"/api/recordings/{id}");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("not_found");
        (await Client.GetAsync($"/api/recordings/{id}")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task PutAudio_WhenViewer_ShouldReturn404()
    {
        var (id, viewer) = await SharedWithViewerAsync("sa-putaudio");

        var response = await PutAudioAsync(viewer, id, [9, 9]);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("not_found");
    }

    [Test]
    public async Task Get_WhenOwnerAndNotShared_ShouldSayPrivate()
    {
        var id = await CreateAsync(Client, NewRequest("sa-private"));

        var body = await JsonOf(await Client.GetAsync($"/api/recordings/{id}"));

        body!["sharingLabel"]!.GetValue<string>().ShouldBe("Private");
    }

    [Test]
    public async Task Get_WhenOwnerAndOnlyRevokedShares_ShouldSayPrivate()
    {
        var (id, _) = await SharedWithViewerAsync("sa-revoked-label");
        var viewerId = await UserIdOfAsync(Client, "sa-revoked-label-viewer@example.test");
        (await Client.DeleteAsync($"/api/recordings/{id}/sharing/people/{viewerId}")).EnsureSuccessStatusCode();

        var body = await JsonOf(await Client.GetAsync($"/api/recordings/{id}"));

        body!["sharingLabel"]!.GetValue<string>().ShouldBe("Private");
    }

    [Test]
    public async Task Get_WhenOwnerAndServerScope_ShouldSayLink()
    {
        var id = await CreateAsync(Client, NewRequest("sa-link-label"));
        (await SetLinkScopeAsync(Client, id, "server")).EnsureSuccessStatusCode();

        var body = await JsonOf(await Client.GetAsync($"/api/recordings/{id}"));

        body!["sharingLabel"]!.GetValue<string>().ShouldBe("Link");
    }

    [Test]
    public async Task Get_WhenViewerSharedOnAnotherDay_ShouldSaySharedThatDay()
    {
        Clock.Advance(TimeSpan.FromDays(10));
        var (id, viewer) = await SharedWithViewerAsync("sa-day");

        var body = await JsonOf(await viewer.GetAsync($"/api/recordings/{id}"));

        body!["sharedLabel"]!.GetValue<string>().ShouldBe("Shared 12 Jan");
    }

    [Test]
    public async Task Get_WhenViewer_ShouldMatchViewerGolden()
    {
        var (id, viewer) = await SharedWithViewerAsync("sa-golden");
        await new SummarySeed(Factory.Services, Clock).SummaryAsync(id, new SummarySpec
        {
            TemplateId = Guid.NewGuid(),
            TemplateName = "Meeting",
            TemplateVersion = 1,
            Versions = [new SpecVersion("## Overview\nThe team agreed to ship on Monday.\n## Decisions\n- Ship on Monday. [12:18]\n")],
        });

        var response = await viewer.GetAsync($"/api/recordings/{id}");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await JsonOf(response);
        ContractShape.AssertMatches(body, "recordings/recording-page-viewer.json");
    }
}
