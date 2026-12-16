using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Corrections;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Tests.Corrections;

// The opt-in (D8, D16, D22, D27, D28) through HTTP. The fixture shares one fake clock, so labels are worked out from it.
[TestFixture]
public class ImproveTranscriptionTests : CorrectionsFixture
{
    private const string URL = "/api/settings/improve-transcription";

    private async Task<HttpClient> PersonAsync(string name)
    {
        await TestUsers.ApprovedAsync($"{name}@example.test");
        return ClientFor($"{name}@example.test");
    }

    private static string SinceLabel(DateTimeOffset at) => $"On since {at.UtcDateTime:d MMM yyyy}";

    private static Task<HttpResponseMessage> SetAsync(HttpClient client, bool joined) => client.PutAsJsonAsync(URL, new SetImproveTranscriptionRequest(joined));

    private static async Task<JsonNode> BodyAsync(HttpResponseMessage response) => (await response.Content.ReadFromJsonAsync<JsonNode>())!;

    [Test]
    public async Task Get_WhenNoRecordingHasAudio_ShouldNotLetThePersonJoin()
    {
        using var person = await PersonAsync("improve-no-audio-get");
        await RecordingAsync(person, withAudio: false);

        var body = await BodyAsync(await person.GetAsync(URL));

        body["shown"]!.GetValue<bool>().ShouldBeTrue();
        body["joined"]!.GetValue<bool>().ShouldBeFalse();
        body["canJoin"]!.GetValue<bool>().ShouldBeFalse();
        body["needsAudioLabel"]!.GetValue<string>().ShouldStartWith("None of your recordings has audio here.");
    }

    [Test]
    public async Task Put_WhenNoRecordingHasAudio_ShouldReturnNoAudioOnServer()
    {
        using var person = await PersonAsync("improve-no-audio");
        await RecordingAsync(person, withAudio: false);

        var response = await SetAsync(person, true);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await BodyAsync(response))["error"]!.GetValue<string>().ShouldBe("no_audio_on_server");
        (await BodyAsync(await person.GetAsync(URL)))["joined"]!.GetValue<bool>().ShouldBeFalse();
    }

    [Test]
    public async Task Put_WhenJoining_ShouldReturnJoinedWithSinceLabel()
    {
        using var person = await PersonAsync("improve-join");
        await RecordingAsync(person, withAudio: true);

        var response = await SetAsync(person, true);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await BodyAsync(response);
        body["joined"]!.GetValue<bool>().ShouldBeTrue();
        body["sinceLabel"]!.GetValue<string>().ShouldBe(SinceLabel(Clock.GetUtcNow()));
        body["canJoin"]!.GetValue<bool>().ShouldBeTrue();
        body["needsAudioLabel"].ShouldBeNull();
    }

    [Test]
    public async Task Put_WhenAlreadyJoined_ShouldKeepTheFirstDate()
    {
        using var person = await PersonAsync("improve-twice");
        await RecordingAsync(person, withAudio: true);
        var first = await BodyAsync(await SetAsync(person, true));
        Clock.Advance(TimeSpan.FromDays(3));

        var body = await BodyAsync(await SetAsync(person, true));

        body["sinceLabel"]!.GetValue<string>().ShouldBe(first["sinceLabel"]!.GetValue<string>());
    }

    [Test]
    public async Task Put_WhenServerSwitchOff_ShouldReturnImproveTranscriptionOff()
    {
        using var person = await PersonAsync("improve-off");
        await RecordingAsync(person, withAudio: true);

        await WithServerSwitchAsync(false, async () =>
        {
            var response = await SetAsync(person, true);

            response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
            (await BodyAsync(response))["error"]!.GetValue<string>().ShouldBe("improve_transcription_off");
        });
    }

    [Test]
    public async Task Get_WhenServerSwitchOff_ShouldNotBeShown()
    {
        using var person = await PersonAsync("improve-hidden");
        await RecordingAsync(person, withAudio: true);

        await WithServerSwitchAsync(false, async () =>
        {
            var body = await BodyAsync(await person.GetAsync(URL));

            body["shown"]!.GetValue<bool>().ShouldBeFalse();
            body["canJoin"]!.GetValue<bool>().ShouldBeFalse();
            body["needsAudioLabel"].ShouldBeNull();
        });
    }

    [Test]
    public async Task Put_WhenLeaving_ShouldClearJoinedEvenWithTheSwitchOff()
    {
        using var person = await PersonAsync("improve-leave-off");
        await RecordingAsync(person, withAudio: true);
        (await SetAsync(person, true)).EnsureSuccessStatusCode();

        await WithServerSwitchAsync(false, async () =>
        {
            var body = await BodyAsync(await SetAsync(person, false));

            body["joined"]!.GetValue<bool>().ShouldBeFalse();
            body["sinceLabel"].ShouldBeNull();
        });
    }

    [Test]
    public async Task Put_WhenLeavingAndRejoining_ShouldKeepCorrectionsCounted()
    {
        const string email = "improve-rejoin@example.test";
        using var person = await PersonAsync("improve-rejoin");
        var id = await RecordingAsync(person, withAudio: true);
        (await SetAsync(person, true)).EnsureSuccessStatusCode();
        var row = await CorrectionsSeed.AddAsync(
            Factory.Services,
            id,
            new TranscriptCorrection { SegmentIndex = 0, StartMs = 0, EndMs = 4200, CharStart = 6, RawBefore = "let's", RawAfter = "lets", Kind = CorrectionKind.Misheard },
            "Okay, lets start with the roadmap.");

        (await SetAsync(person, false)).EnsureSuccessStatusCode();
        Clock.Advance(TimeSpan.FromDays(2));
        var rejoined = await BodyAsync(await SetAsync(person, true));

        rejoined["joined"]!.GetValue<bool>().ShouldBeTrue();
        rejoined["sinceLabel"]!.GetValue<string>().ShouldBe(SinceLabel(Clock.GetUtcNow()));
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var kept = await db.TranscriptCorrections.AsNoTracking().SingleAsync(c => c.RecordingId == id);
        kept.Id.ShouldBe(row.Id);
        kept.State.ShouldBe(CorrectionState.Applied);
        (await db.Users.AsNoTracking().SingleAsync(u => u.Email == email)).ImproveTranscriptionSince.ShouldNotBeNull();
    }

    [Test]
    public async Task CanCorrectAsync_WhenSwitchOnJoinedOwnerAndAudio_ShouldBeTrue()
    {
        using var person = await PersonAsync("improve-can");
        var id = await RecordingAsync(person, withAudio: true);
        (await SetAsync(person, true)).EnsureSuccessStatusCode();

        (await CanCorrectAsync("improve-can@example.test", id)).ShouldBeTrue();
    }

    [Test]
    public async Task CanCorrectAsync_WhenNotJoined_ShouldBeFalse()
    {
        using var person = await PersonAsync("improve-can-not-joined");
        var id = await RecordingAsync(person, withAudio: true);

        (await CanCorrectAsync("improve-can-not-joined@example.test", id)).ShouldBeFalse();
    }

    [Test]
    public async Task CanCorrectAsync_WhenRecordingHasNoAudio_ShouldBeFalse()
    {
        using var person = await PersonAsync("improve-can-no-audio");
        await RecordingAsync(person, withAudio: true);
        (await SetAsync(person, true)).EnsureSuccessStatusCode();
        var silent = await RecordingAsync(person, withAudio: false);

        (await CanCorrectAsync("improve-can-no-audio@example.test", silent)).ShouldBeFalse();
    }

    [Test]
    public async Task CanCorrectAsync_WhenNotTheOwner_ShouldBeFalse()
    {
        using var owner = await PersonAsync("improve-can-owner");
        using var other = await PersonAsync("improve-can-other");
        var id = await RecordingAsync(owner, withAudio: true);
        await RecordingAsync(other, withAudio: true);
        (await SetAsync(other, true)).EnsureSuccessStatusCode();

        (await CanCorrectAsync("improve-can-other@example.test", id)).ShouldBeFalse();
    }

    [Test]
    public async Task CanCorrectAsync_WhenServerSwitchOff_ShouldBeFalse()
    {
        using var person = await PersonAsync("improve-can-off");
        var id = await RecordingAsync(person, withAudio: true);
        (await SetAsync(person, true)).EnsureSuccessStatusCode();

        await WithServerSwitchAsync(false, async () => (await CanCorrectAsync("improve-can-off@example.test", id)).ShouldBeFalse());
    }

    private async Task<bool> CanCorrectAsync(string email, Guid recordingId)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var userId = (await db.Users.AsNoTracking().SingleAsync(u => u.Email == email)).Id;
        Recording recording = await db.Recordings.AsNoTracking().SingleAsync(r => r.Id == recordingId);
        return await scope.ServiceProvider.GetRequiredService<IImproveTranscription>().CanCorrectAsync(userId, recording);
    }
}
