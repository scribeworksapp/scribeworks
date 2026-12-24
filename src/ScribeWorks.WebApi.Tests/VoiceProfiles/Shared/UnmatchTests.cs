using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Recordings.Sharing.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Shared;

// Taking a colleague's match off a speaker: who may, what it changes, and who is told.
[TestFixture]
public class UnmatchTests : SharedSpeakersFixture
{
    private async Task<Guid> SpeakerIdAsync(Guid recording, int number) => (await ReadSpeakersAsync(recording)).Speakers.Single(s => s.Number == number).Id;

    private async Task<HttpResponseMessage> UnmatchAsync(HttpClient client, Guid recording, int number)
        => await client.PostAsync($"/api/recordings/{recording}/speakers/{await SpeakerIdAsync(recording, number)}/unmatch", null);

    // Who the matching would compare this recording with, among the people of this test.
    private async Task<IReadOnlyList<Guid>> ComparedAsync(Guid recording, Guid owner, params Guid[] among)
    {
        using var scope = Factory.Services.CreateScope();
        var prints = await scope.ServiceProvider.GetRequiredService<ISharedVoiceReader>().PrintsForAsync(recording, owner);
        return prints.Select(p => p.UserId).Where(among.Contains).ToList();
    }

    private static async Task<IReadOnlyList<Guid>> SharedWithAsync(HttpClient owner, Guid recording)
        => (await owner.GetFromJsonAsync<SharingView>($"/api/recordings/{recording}/sharing"))!.People.Select(p => p.UserId).ToList();

    [Test]
    public async Task Unmatch_ByTheOwner_ShouldClearTheNameAndMatchAndAnswerTheView()
    {
        var (sam, lena, id) = await SceneAsync("owner-unmatch");

        var response = await UnmatchAsync(sam.Client, id, 2);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var row = RowOf((await response.Content.ReadFromJsonAsync<JsonNode>())!, 2);
        Text(row, "name").ShouldBeNull();
        Text(row, "match").ShouldBeNull();
        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldBeNull();
        (await Voice.ReadSpeakerMatchesAsync(id)).Single(m => m.Number == 2).ShouldBe(new(2, null, VoiceMatch.None, null, null));
        Text(RowOf(await ViewAsync(sam.Client, id), 1), "match").ShouldBe("matched");
        ToldAbout(id).ShouldBeEmpty();
        lena.Id.ShouldNotBe(Guid.Empty);
    }

    [Test]
    public async Task Unmatch_ByTheOwner_ShouldKeepTheColleagueFromBeingMatchedAgainInThatRecording()
    {
        var (sam, lena, id) = await SceneAsync("decline");
        (await ComparedAsync(id, sam.Id, lena.Id)).ShouldBe([lena.Id]);

        (await UnmatchAsync(sam.Client, id, 2)).EnsureSuccessStatusCode();

        (await ComparedAsync(id, sam.Id, lena.Id)).ShouldBeEmpty();
    }

    [Test]
    public async Task Unmatch_WhenTheColleagueWasAlreadyDeclined_ShouldStillClearTheSpeaker()
    {
        var (sam, lena, id) = await SceneAsync("already-declined");
        await Voice.SeedDeclineAsync(id, lena.Email);

        (await UnmatchAsync(sam.Client, id, 2)).EnsureSuccessStatusCode();

        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldBeNull();
        (await ComparedAsync(id, sam.Id, lena.Id)).ShouldBeEmpty();
    }

    [Test]
    public async Task Unmatch_ByTheMatchedPerson_ShouldClearItDeclineThemAndTellTheOwner()
    {
        var (sam, lena, id) = await SceneAsync("self-unmatch", ownerSigned: true);
        (await ShareAsync(sam.Client, id, lena.Id)).EnsureSuccessStatusCode();

        var response = await UnmatchAsync(lena.Client, id, 2);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        Text(RowOf((await response.Content.ReadFromJsonAsync<JsonNode>())!, 2), "match").ShouldBeNull();
        (await Voice.ReadSpeakerMatchesAsync(id)).Single(m => m.Number == 2).ShouldBe(new(2, null, VoiceMatch.None, null, null));
        (await ComparedAsync(id, sam.Id, lena.Id)).ShouldBeEmpty();
        ToldAbout(id).ShouldBe([sam.Id]);
    }

    [Test]
    public async Task Unmatch_ByTheMatchedPersonWhoCannotOpenTheRecording_ShouldBe404AndChangeNothing()
    {
        var (sam, lena, id) = await SceneAsync("no-access");

        var response = await UnmatchAsync(lena.Client, id, 2);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldBe(lena.Id);
        (await SharedWithAsync(sam.Client, id)).ShouldNotContain(lena.Id);
        ToldAbout(id).ShouldBeEmpty();
    }

    [Test]
    public async Task Unmatch_ByAnotherViewer_ShouldBe404ChangeNothingAndWriteNoShareRow()
    {
        var (sam, lena, id) = await SceneAsync("stranger");
        (await SetLinkScopeAsync(sam.Client, id, "server")).EnsureSuccessStatusCode();
        (await ShareAsync(sam.Client, id, lena.Id)).EnsureSuccessStatusCode();
        var mara = await PersonAsync("mara-stranger@example.test");

        var response = await UnmatchAsync(mara.Client, id, 2);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldBe(lena.Id);
        (await SharedWithAsync(sam.Client, id)).ShouldNotContain(mara.Id);
        ToldAbout(id).ShouldBeEmpty();
    }

    [Test]
    public async Task Unmatch_ByAPersonWhoCannotOpenTheRecording_ShouldBe404()
    {
        var (_, _, id) = await SceneAsync("outsider");
        var mara = await PersonAsync("mara-outsider@example.test");

        (await UnmatchAsync(mara.Client, id, 2)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Unmatch_OnTheOwnersOwnMatch_ShouldBe404AndChangeNothing()
    {
        var (sam, _, id) = await SceneAsync("own-match");

        (await UnmatchAsync(sam.Client, id, 1)).StatusCode.ShouldBe(HttpStatusCode.NotFound);

        (await Voice.ReadSpeakerMatchesAsync(id)).Single(m => m.Number == 1).VoiceMatch.ShouldBe(VoiceMatch.Matched);
    }

    [Test]
    public async Task Unmatch_OnAHandTypedName_ShouldBe404()
    {
        var (sam, _, id) = await SceneAsync("hand-typed");

        (await UnmatchAsync(sam.Client, id, 3)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        var speaker = await SpeakerIdAsync(id, 3);
        (await sam.Client.PatchAsJsonAsync($"/api/recordings/{id}/speakers/{speaker}", new { name = "Robert Lee" })).EnsureSuccessStatusCode();

        (await UnmatchAsync(sam.Client, id, 3)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await Voice.ReadSpeakerMatchesAsync(id)).Single(m => m.Number == 3).Name.ShouldBe("Robert Lee");
    }

    [Test]
    public async Task Unmatch_ForAnUnknownSpeakerOrRecording_ShouldBe404()
    {
        var (sam, _, id) = await SceneAsync("unknown");

        (await sam.Client.PostAsync($"/api/recordings/{id}/speakers/{Guid.NewGuid()}/unmatch", null)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await sam.Client.PostAsync($"/api/recordings/{Guid.NewGuid()}/speakers/{await SpeakerIdAsync(id, 2)}/unmatch", null)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Unmatch_Twice_ShouldAnswer404TheSecondTime()
    {
        var (sam, _, id) = await SceneAsync("twice");

        (await UnmatchAsync(sam.Client, id, 2)).EnsureSuccessStatusCode();

        (await UnmatchAsync(sam.Client, id, 2)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [TestCase(SpeakersState.Queued)]
    [TestCase(SpeakersState.Running)]
    public async Task Unmatch_WhileSpeakersRun_ShouldBe409SpeakersBusyAndChangeNothing(SpeakersState state)
    {
        var (sam, lena, id) = await SceneAsync($"busy-{state}");
        await SetStateAsync(id, state, 10);

        var response = await UnmatchAsync(sam.Client, id, 2);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("speakers_busy");
        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldBe(lena.Id);
    }

    [Test]
    public async Task Unmatch_WhenSignedOut_ShouldBe401()
    {
        var (_, _, id) = await SceneAsync("signed-out");

        (await UnmatchAsync(AnonymousClient, id, 2)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task IsMe_WhenYesWithColleaguesAbout_ShouldLeaveTheirMatchesOnOtherSpeakers()
    {
        var (sam, lena, id) = await SceneAsync("isme-yes");

        (await sam.Client.PostAsJsonAsync($"/api/recordings/{id}/speakers/{await SpeakerIdAsync(id, 3)}/me", new { isMe = true })).EnsureSuccessStatusCode();

        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldBe(lena.Id);
        var matches = await Voice.ReadSpeakerMatchesAsync(id);
        matches.Single(m => m.Number == 2).ShouldBe(new(2, lena.Name, VoiceMatch.Matched, 0.8, null));
        matches.Single(m => m.Number == 3).ShouldBe(new(3, sam.Name, VoiceMatch.Confirmed, null, null));
        matches.Single(m => m.Number == 1).ShouldBe(new(1, null, VoiceMatch.None, null, null));
    }

    [Test]
    public async Task IsMe_WhenYesOnAColleaguesMatch_ShouldMakeItTheOwnersWithNoColleague()
    {
        var (sam, _, id) = await SceneAsync("isme-takeover");

        (await sam.Client.PostAsJsonAsync($"/api/recordings/{id}/speakers/{await SpeakerIdAsync(id, 2)}/me", new { isMe = true })).EnsureSuccessStatusCode();

        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldBeNull();
        (await Voice.ReadSpeakerMatchesAsync(id)).Single(m => m.Number == 2).ShouldBe(new(2, sam.Name, VoiceMatch.Confirmed, null, null));
        Text(RowOf(await ViewAsync(sam.Client, id), 2), "unmatch").ShouldBe("own");
    }

    [Test]
    public async Task IsMe_WhenNoOnAColleaguesMatch_ShouldBe404AndChangeNothing()
    {
        var (sam, lena, id) = await SceneAsync("isme-no");

        var response = await sam.Client.PostAsJsonAsync($"/api/recordings/{id}/speakers/{await SpeakerIdAsync(id, 2)}/me", new { isMe = false });

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldBe(lena.Id);
        (await Voice.ReadSpeakerMatchesAsync(id)).Single(m => m.Number == 2).VoiceMatch.ShouldBe(VoiceMatch.Matched);
    }

    [Test]
    public async Task IsMe_WhenNoOnTheOwnersOwnMatch_ShouldStillDeclineItAndKeepTheColleague()
    {
        var (sam, lena, id) = await SceneAsync("isme-no-own");

        (await sam.Client.PostAsJsonAsync($"/api/recordings/{id}/speakers/{await SpeakerIdAsync(id, 1)}/me", new { isMe = false })).EnsureSuccessStatusCode();

        (await Voice.ReadSpeakerMatchesAsync(id)).Single(m => m.Number == 1).ShouldBe(new(1, null, VoiceMatch.Declined, null, null));
        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldBe(lena.Id);
    }
}
