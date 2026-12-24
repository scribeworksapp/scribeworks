using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Speakers.Phone;

// The server's side of C5 and C6: what is stored, what is authoritative, the errors, and the source going back to the server.
[TestFixture]
public class PhoneSpeakersAcceptTests : PhoneSpeakersFixture
{
    [Test]
    public async Task Create_UsesPhoneSegmentSpeakers()
    {
        var id = await CreateWithPhoneSpeakersAsync("accept-create");

        var page = await PageAsync(id);

        // Line 3 overlaps the phone's turn for speaker 4, but the phone says 1, and the phone is authoritative.
        LineNumbers(page).ShouldBe(new int?[] { 1, 2, 3, 1, 2, 4 });
        var stored = await ReadAsync(id);
        stored.Source.ShouldBe(SpeakersSource.Phone);
        stored.Engine.ShouldBe("phone:pyannote-segmentation-3.0");
        stored.PhoneName.ShouldBe("Pixel 9");
        stored.Expected.ShouldBeNull();
        stored.Turns.ShouldBe([(0, 4200, 1), (4200, 9800, 2), (9800, 13100, 3), (13100, 17500, 4), (17500, 21900, 2), (21900, 26400, 4)]);
    }

    [Test]
    public async Task Create_WhenTurnsOverlap_ShouldStoreThemAsSent()
    {
        var body = CreateBody("accept-create-overlap");
        // Speaker 2 starts talking 700 ms before speaker 1 stops.
        body["speakers"]!["turns"]![1]!["startMs"] = 3500;

        var response = await Client.PostAsJsonAsync("/api/recordings", body);

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var id = Guid.Parse((await JsonOf(response))!["id"]!.GetValue<string>());
        LineNumbers(await PageAsync(id)).ShouldBe(new int?[] { 1, 2, 3, 1, 2, 4 });
        (await ReadAsync(id)).Turns.ShouldBe([(0, 4200, 1), (3500, 9800, 2), (9800, 13100, 3), (13100, 17500, 4), (17500, 21900, 2), (21900, 26400, 4)]);
    }

    [Test]
    public async Task Put_WhenTurnsOverlap_ShouldStoreThemAsSent()
    {
        var id = await CreateWithPhoneSpeakersAsync("accept-put-overlap");
        var body = PutBody();
        body["speakers"]!["turns"]![1]!["startMs"] = 9000;

        var response = await PutPhoneSpeakersAsync(id, body);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await ReadAsync(id)).Turns.ShouldBe([(0, 9800, 1), (9000, 17500, 2), (17500, 26400, 3)]);
    }

    [Test]
    public async Task Put_KeepsNamesAndAppliesSegments()
    {
        var id = await CreateWithPhoneSpeakersAsync("accept-put");

        var response = await PutPhoneSpeakersAsync(id, PutBody());

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var page = await PageAsync(id);
        LineNumbers(page).ShouldBe(new int?[] { 1, 1, 2, 2, 3, 3 });
        // Names: Put_KeepsANameThePersonGaveOnTheServer pins the rule (the server's carried name wins, the phone fills the rest).
        var stored = await ReadAsync(id);
        stored.Source.ShouldBe(SpeakersSource.Phone);
        stored.Expected.ShouldBe(3);
        stored.Turns.ShouldBe([(0, 9800, 1), (9800, 17500, 2), (17500, 26400, 3)]);
    }

    [Test]
    public async Task Put_WrongLineCount_Returns400()
    {
        var id = await CreateWithPhoneSpeakersAsync("accept-put-lines");
        var body = PutBody();
        body["segments"]!.AsArray().RemoveAt(5);

        var response = await PutPhoneSpeakersAsync(id, body);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("invalid_request");
        (await ReadAsync(id)).Turns.Count.ShouldBe(6);
    }

    [Test]
    public async Task Put_WhileQueued_Returns409()
    {
        var id = await CreateWithPhoneSpeakersAsync("accept-put-busy");
        await SetStateAsync(id, SpeakersState.Queued);

        var response = await PutPhoneSpeakersAsync(id, PutBody());

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("speakers_busy");
    }

    [Test]
    public async Task Create_BadSpeakers_Returns400AndStoresNothing()
    {
        var body = CreateBody("accept-create-bad");
        body["segments"]![0]!["speaker"] = 9;

        var response = await Client.PostAsJsonAsync("/api/recordings", body);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("invalid_request");
        (await CountAsync("accept-create-bad")).ShouldBe((0, 0, 0));
    }

    [Test]
    public async Task Create_LineSpeakerWithoutBlock_Returns400AndStoresNothing()
    {
        var body = CreateBody("accept-create-no-block");
        body.AsObject().Remove("speakers");

        var response = await Client.PostAsJsonAsync("/api/recordings", body);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("invalid_request");
        (await CountAsync("accept-create-no-block")).ShouldBe((0, 0, 0));
    }

    [Test]
    public async Task Create_NameLongerThanTheLimit_Returns400AndStoresNothing()
    {
        var body = CreateBody("accept-create-long-name");
        body["speakers"]!["names"]![0]!["name"] = new string('x', 101);

        var response = await Client.PostAsJsonAsync("/api/recordings", body);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("invalid_request");
        (await CountAsync("accept-create-long-name")).ShouldBe((0, 0, 0));
    }

    [Test]
    public async Task Put_NameLongerThanTheLimit_Returns400AndChangesNothing()
    {
        var id = await CreateWithPhoneSpeakersAsync("accept-put-long-name");
        var body = PutBody();
        body["speakers"]!["names"]![0]!["name"] = new string('x', 101);

        var response = await PutPhoneSpeakersAsync(id, body);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ReadAsync(id)).Turns.Count.ShouldBe(6);
    }

    [Test]
    public async Task Put_KeepsANameThePersonGaveOnTheServer()
    {
        var id = await CreateWithPhoneSpeakersAsync("accept-put-server-name");
        var speakerId = (await SpeakersViewAsync(id))["rows"]!.AsArray().Single(r => r!["number"]!.GetValue<int>() == 1)!["id"]!.GetValue<string>();
        (await Client.PatchAsJsonAsync($"/api/recordings/{id}/speakers/{speakerId}", new { name = "Robert Lee" })).EnsureSuccessStatusCode();
        // The same turns and lines as the create, so every speaker carries over; the phone now calls speaker 1 "Rob".
        var body = Golden.Load(CreateGolden);
        var put = new JsonObject
        {
            ["phoneName"] = "Pixel 9",
            ["speakers"] = body["speakers"]!.DeepClone(),
            ["segments"] = new JsonArray(body["segments"]!.AsArray().Select(s => (JsonNode?)s!["speaker"]!.GetValue<int>()).ToArray()),
        };
        put["speakers"]!["names"] = new JsonArray(new JsonObject { ["number"] = 1, ["name"] = "Rob" });

        (await PutPhoneSpeakersAsync(id, put)).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var names = (await SpeakersViewAsync(id))["rows"]!.AsArray().ToDictionary(r => r!["number"]!.GetValue<int>(), r => r!["name"]?.GetValue<string>());
        names[1].ShouldBe("Robert Lee");
    }

    [Test]
    public async Task IdentifyAgain_SetsSourceServer()
    {
        var id = await CreateWithPhoneSpeakersAsync("accept-identify");
        (await PutAudioAsync(Client, id, new byte[2048])).EnsureSuccessStatusCode();
        Diarizer.Script(new SpeakerTurn(0, 26400, 0));

        (await Client.PostAsJsonAsync($"/api/recordings/{id}/speakers/identify", new { keepFixes = true, expectedSpeakers = (int?)null })).StatusCode
            .ShouldBe(HttpStatusCode.Accepted);

        var stored = await WaitForAsync(id, s => s.State == SpeakersState.Done && s.Source == SpeakersSource.Server);
        stored.Source.ShouldBe(SpeakersSource.Server);
        // Cluster 0 is the diarizer's label; the stored turn carries the number of the speaker it became (the one it carried over: 2).
        stored.Turns.ShouldBe([(0, 26400, 2)]);
        (await SpeakersViewAsync(id))["source"]!.GetValue<string>().ShouldBe("server");
    }

    private sealed record Stored(SpeakersState State, SpeakersSource Source, string? Engine, string? PhoneName, int? Expected, List<(int Start, int End, int Number)> Turns);

    private async Task<Stored> ReadAsync(Guid id)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var r = await db.Recordings.AsNoTracking().SingleAsync(x => x.Id == id);
        var turns = await db.RecordingSpeakerTurns.AsNoTracking().Where(t => t.RecordingId == id).OrderBy(t => t.Index).ToListAsync();
        return new Stored(r.SpeakersState, r.SpeakersSource, r.SpeakersEngine, r.SpeakersPhoneName, r.SpeakersExpected, turns.Select(t => ((int)t.StartMs, (int)t.EndMs, t.Number)).ToList());
    }

    // The recordings, speakers and turns stored under an external id.
    private async Task<(int Recordings, int Speakers, int Turns)> CountAsync(string externalId)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var ids = await db.Recordings.Where(r => r.ExternalId == externalId).Select(r => r.Id).ToListAsync();
        return (ids.Count, await db.Speakers.CountAsync(s => ids.Contains(s.RecordingId)), await db.RecordingSpeakerTurns.CountAsync(t => ids.Contains(t.RecordingId)));
    }

    private async Task<Stored> WaitForAsync(Guid id, Func<Stored, bool> condition)
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        using var ticks = new PeriodicTimer(TimeSpan.FromMilliseconds(20));
        var read = await ReadAsync(id);
        try
        {
            while (!condition(read))
            {
                await ticks.WaitForNextTickAsync(deadline.Token);
                read = await ReadAsync(id);
            }
        }
        catch (OperationCanceledException)
        {
            // Out of time: the assertion below says where the recording stayed.
        }

        condition(read).ShouldBeTrue($"the recording stayed {read.State} from {read.Source}");
        return read;
    }

    private async Task<JsonNode> SpeakersViewAsync(Guid id) => (await PageAsync(id))["speakers"]!;

    private async Task<JsonNode> PageAsync(Guid id)
    {
        var response = await Client.GetAsync($"/api/recordings/{id}");
        response.EnsureSuccessStatusCode();
        return (await JsonOf(response))!;
    }

    private static int?[] LineNumbers(JsonNode page)
    {
        var numbers = page["speakers"]!["rows"]!.AsArray().ToDictionary(r => r!["id"]!.GetValue<string>(), r => r!["number"]!.GetValue<int>());
        return page["segments"]!.AsArray().OrderBy(s => s!["index"]!.GetValue<int>())
            .Select(s => s!["speakerId"]?.GetValue<string>() is { } speakerId ? numbers[speakerId] : (int?)null).ToArray();
    }
}
