using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Speakers.Phone;

// The Speakers block of a recording whose speakers the phone found: the labels of C7.
[TestFixture]
public class ViewPhoneTests : SpeakersFixture
{
    private const string GOLDEN = "speakers/recording-page-speakers-phone.json";

    // A recording with ten lines, four speakers (the first three named, six lines moved by hand) and the phone's turns. The rows are
    // written straight to the database with the server-data schema, not through the create path.
    private async Task<Guid> SeedPhoneRecordingAsync(string externalId, string? phoneName, int? expected)
    {
        var segments = Enumerable.Range(0, 10).Select(i => new SegmentInput(i * 60_000, (i + 1) * 60_000, $"Line {i}.")).ToList();
        var id = await CreateAsync(Client, NewRequest(externalId, phoneName: null) with { Segments = segments, DurationMs = 600_000 });
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var recording = await db.Recordings.SingleAsync(r => r.Id == id);
        var rows = await db.RecordingSegments.Where(s => s.RecordingId == id).OrderBy(s => s.Index).ToListAsync();
        var names = new[] { "Joel", "Mara Okafor", "Dev Patel", null };
        var speakers = names.Select((name, i) => new Speaker { Id = Guid.NewGuid(), RecordingId = id, Number = i + 1, Name = name, CreatedAt = Clock.GetUtcNow() }).ToList();
        db.Speakers.AddRange(speakers);
        foreach (var (segment, i) in rows.Select((s, i) => (s, i)))
        {
            segment.MachineSpeakerId = speakers[i % 4].Id;
            segment.HandSpeakerId = i < 6 ? speakers[0].Id : null;
            db.RecordingSpeakerTurns.Add(new RecordingSpeakerTurn { RecordingId = id, Index = i, StartMs = segment.StartMs, EndMs = segment.EndMs, Number = (i % 4) + 1 });
        }

        recording.RecordedOffsetMinutes = 0;
        recording.SpeakersState = SpeakersState.Done;
        recording.SpeakersProgress = 100;
        recording.SpeakersFoundAt = new DateTimeOffset(2026, 12, 3, 10, 45, 0, TimeSpan.Zero);
        recording.SpeakersEngine = "phone:pyannote-segmentation-3.0";
        recording.SpeakersSource = SpeakersSource.Phone;
        recording.SpeakersPhoneName = phoneName;
        recording.SpeakersExpected = expected;
        await db.SaveChangesAsync();
        return id;
    }

    private async Task<JsonNode> SpeakersOfAsync(Guid id)
    {
        var response = await Client.GetAsync($"/api/recordings/{id}");
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonNode>())!["speakers"]!;
    }

    [Test]
    public async Task PhoneRecording_MatchesGolden()
    {
        var id = await SeedPhoneRecordingAsync("view-phone-golden", "Pixel 8", null);

        var speakers = await SpeakersOfAsync(id);

        var golden = Golden.Load(GOLDEN);
        foreach (var key in new[] { "state", "progressPct", "statusLabel", "errorLabel", "foundLabel", "engineLabel", "fixesLabel", "shortLabel", "source", "sourceTag", "footerLabel", "peopleLabel", "peopleCount" })
        {
            speakers[key]?.ToJsonString().ShouldBe(golden["speakers"]![key]?.ToJsonString(), key);
        }

        speakers["rows"]!.AsArray().Count.ShouldBe(golden["speakers"]!["rows"]!.AsArray().Count);
    }

    [Test]
    public async Task NoPhoneName_SaysThisPhone()
    {
        var id = await SeedPhoneRecordingAsync("view-phone-noname", null, null);

        var speakers = await SpeakersOfAsync(id);

        speakers["footerLabel"]!.GetValue<string>().ShouldBe("Found on this phone with People: Auto. Identify again runs on your server.");
        speakers["sourceTag"]!.GetValue<string>().ShouldBe("Found on phone");
    }

    [Test]
    public async Task PeopleSet_ShowsTheNumberAndWhatWasFound()
    {
        var id = await SeedPhoneRecordingAsync("view-phone-people", "Pixel 8", 3);

        var speakers = await SpeakersOfAsync(id);

        speakers["peopleLabel"]!.GetValue<string>().ShouldBe("3 · found 4");
        speakers["peopleCount"]!.GetValue<int>().ShouldBe(3);
        speakers["footerLabel"]!.GetValue<string>().ShouldBe("Found on Pixel 8 with People: 3. Identify again runs on your server.");
    }
}
