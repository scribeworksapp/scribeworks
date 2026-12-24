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

// What the phone's recording goes through on the server, with the public API and only the engine faked: the create with the C5
// golden, the view, the audio that follows, a C6 re-run and a server Identify again.
[TestFixture]
public class PhoneSpeakersJourneyTests : PhoneSpeakersFixture
{
    private const string ViewGolden = "speakers/recording-page-speakers-phone.json";

    [Test]
    public async Task Journey_CreateViewAudioPutIdentifyAgain_ShouldShowPhoneThenServer()
    {
        var id = await CreateWithPhoneSpeakersAsync("journey-phone");

        // The view shows the phone as the source, with the labels of the C7 golden. The golden's phone is a Pixel 8 and the create's is
        // a Pixel 9, so the footer is the golden's with that name; the found time is the server's clock, not the golden's.
        var speakers = await SpeakersOfAsync(id);
        var golden = Golden.Load(ViewGolden)["speakers"]!;
        speakers["state"]!.GetValue<string>().ShouldBe("done");
        speakers["source"]!.GetValue<string>().ShouldBe(golden["source"]!.GetValue<string>());
        speakers["sourceTag"]!.GetValue<string>().ShouldBe(golden["sourceTag"]!.GetValue<string>());
        speakers["engineLabel"]!.GetValue<string>().ShouldBe(golden["engineLabel"]!.GetValue<string>());
        speakers["peopleLabel"]!.GetValue<string>().ShouldBe(golden["peopleLabel"]!.GetValue<string>());
        speakers["peopleCount"]!.GetValue<int>().ShouldBe(golden["peopleCount"]!.GetValue<int>());
        speakers["footerLabel"]!.GetValue<string>().ShouldBe(golden["footerLabel"]!.GetValue<string>().Replace("Pixel 8", "Pixel 9"));
        speakers["foundLabel"]!.GetValue<string>().ShouldEndWith("on phone");
        NamedRows(speakers).ShouldBe(["Lena Fischer", "Mara Okafor"]);

        // The audio that follows queues no job: the phone's result stands.
        (await PutAudioAsync(Client, id, new byte[2048])).EnsureSuccessStatusCode();
        (await SpeakersOfAsync(id))["state"]!.GetValue<string>().ShouldBe("done");
        Diarizer.Calls.Count(c => c.AudioPath.Contains(id.ToString("N"))).ShouldBe(0);

        // A C6 re-run to 3 people: the phone's lines apply, the names stay, the source stays the phone.
        (await PutPhoneSpeakersAsync(id, PutBody())).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var after = await SpeakersOfAsync(id);
        after["source"]!.GetValue<string>().ShouldBe("phone");
        after["peopleCount"]!.GetValue<int>().ShouldBe(3);
        after["peopleLabel"]!.GetValue<string>().ShouldBe("3 · found 3");
        NamedRows(after).ShouldBe(["Lena Fischer", "Mara Okafor"]);
        Diarizer.Calls.Count(c => c.AudioPath.Contains(id.ToString("N"))).ShouldBe(0);

        // Identify again runs on the server and the source goes to the server.
        Diarizer.Script(new SpeakerTurn(0, 26400, 0));
        (await Client.PostAsJsonAsync($"/api/recordings/{id}/speakers/identify", new { keepFixes = true, expectedSpeakers = (int?)null })).StatusCode
            .ShouldBe(HttpStatusCode.Accepted);
        var server = await WaitForAsync(id, s => s["state"]!.GetValue<string>() == "done" && s["source"]?.GetValue<string>() == "server");
        server["sourceTag"].ShouldBeNull();
        server["footerLabel"].ShouldBeNull();
        Diarizer.Calls.Count(c => c.AudioPath.Contains(id.ToString("N"))).ShouldBe(1);
    }

    [Test]
    public async Task Journey_BadBlockThenBusyRun_ShouldGive400AndStoreNothingThen409()
    {
        var body = CreateBody("journey-bad");
        // The third turn now starts before the second: out of order.
        body["speakers"]!["turns"]![2]!["startMs"] = 100;

        var rejected = await Client.PostAsJsonAsync("/api/recordings", body);

        rejected.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await JsonOf(rejected))!["error"]!.GetValue<string>().ShouldBe("invalid_request");
        (await CountAsync("journey-bad")).ShouldBe((0, 0, 0));

        var id = await CreateWithPhoneSpeakersAsync("journey-busy");
        await SetStateAsync(id, SpeakersState.Queued);

        var busy = await PutPhoneSpeakersAsync(id, PutBody());

        busy.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await JsonOf(busy))!["error"]!.GetValue<string>().ShouldBe("speakers_busy");
        (await CountAsync("journey-busy")).Turns.ShouldBe(6);
    }

    private async Task<JsonNode> SpeakersOfAsync(Guid id)
    {
        var response = await Client.GetAsync($"/api/recordings/{id}");
        response.EnsureSuccessStatusCode();
        return (await JsonOf(response))!["speakers"]!;
    }

    private static string[] NamedRows(JsonNode speakers)
        => speakers["rows"]!.AsArray().Select(r => r!["name"]?.GetValue<string>()).OfType<string>().Order().ToArray();

    private async Task<JsonNode> WaitForAsync(Guid id, Func<JsonNode, bool> condition)
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        using var ticks = new PeriodicTimer(TimeSpan.FromMilliseconds(20));
        var read = await SpeakersOfAsync(id);
        try
        {
            while (!condition(read))
            {
                await ticks.WaitForNextTickAsync(deadline.Token);
                read = await SpeakersOfAsync(id);
            }
        }
        catch (OperationCanceledException)
        {
            // Out of time: the assertion below says where the recording stayed.
        }

        condition(read).ShouldBeTrue($"the recording stayed {read["state"]} from {read["source"]}");
        return read;
    }

    // The recordings, speakers and turns stored under an external id.
    private async Task<(int Recordings, int Speakers, int Turns)> CountAsync(string externalId)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var ids = await db.Recordings.Where(r => r.ExternalId == externalId).Select(r => r.Id).ToListAsync();
        return (ids.Count, await db.Speakers.CountAsync(s => ids.Contains(s.RecordingId)), await db.RecordingSpeakerTurns.CountAsync(t => ids.Contains(t.RecordingId)));
    }
}
