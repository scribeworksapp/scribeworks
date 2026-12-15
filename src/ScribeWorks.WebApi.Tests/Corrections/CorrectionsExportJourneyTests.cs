using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Tests.Corrections.Export;
using ScribeWorks.WebApi.Tests.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Corrections;

// One journey for the export (SCR-1499, C5): a person who joined corrects and clears lines of a recording whose audio is on the server,
// and the admin reads the page and the zip. The real selection and the real writer run together, with ffmpeg cutting the clips.
[TestFixture]
[CancelAfter(120000)]
public class CorrectionsExportJourneyTests : CorrectionsFixture
{
    private const string HEARD_0 = "Okay, let's start with the roadmap.";
    private const string WRITTEN_0 = "Okay, let's start with the plan.";
    private const string HEARD_1 = "First item is the mobile release.";
    private const double LINE_0_SECONDS = 4.2;
    private const double LINE_1_SECONDS = 5.6;
    private const double CLIP_TOLERANCE_SECONDS = 0.02;
    private const int WAV_HEADER_BYTES = 44;

    [SetUp]
    public async Task Reset()
    {
        EngineRequirements.RequireFfmpeg();
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.TranscriptCorrections.RemoveRange(await db.TranscriptCorrections.ToListAsync());
        foreach (var user in await db.Users.Where(u => u.ImproveTranscriptionSince != null).ToListAsync())
        {
            user.ImproveTranscriptionSince = null;
        }

        await db.SaveChangesAsync();
    }

    private static double SecondsOf(byte[] wav) => (wav.Length - WAV_HEADER_BYTES) / 2.0 / TestWav.SAMPLE_RATE;

    private static string CorrectionUrl(Guid id, int index) => $"/api/recordings/{id}/segments/{index}/correction";

    // A person with a recording of their own whose audio is a real 12 s tone (NewRequest's first two lines, 0 to 4.2 s and 4.2 to 9.8 s, fall inside it),
    // who then joins (a person can only join once a recording of theirs has audio on the server, D22).
    private async Task<(HttpClient Person, Guid Id)> JoinedWithToneAsync()
    {
        var person = ClientFor(await TestUsers.ApprovedAsync($"export-journey-{Guid.NewGuid():N}@example.test"));
        var id = await RecordingWithToneAsync(person);
        (await person.PutAsJsonAsync("/api/settings/improve-transcription", new SetImproveTranscriptionRequest(true))).EnsureSuccessStatusCode();
        return (person, id);
    }

    private async Task<Guid> RecordingWithToneAsync(HttpClient person)
    {
        var id = await RecordingAsync(person, withAudio: false);
        (await PutAudioAsync(person, id, TestWav.Tone(12), "audio/wav")).EnsureSuccessStatusCode();
        return id;
    }

    private static async Task<CorrectionResultView> CorrectAsync(HttpClient person, Guid id, int index, string now, string was)
    {
        var response = await person.PostAsJsonAsync(CorrectionUrl(id, index), new CorrectLineRequest("raw", now, was));
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<CorrectionResultView>())!;
    }

    private async Task<CorrectionsPageView> PageAsync() => (await Client.GetFromJsonAsync<CorrectionsPageView>("/api/admin/corrections?days=90"))!;

    private async Task<ExportZip> ZipAsync()
    {
        var response = await Client.GetAsync("/api/admin/corrections/export?days=90");
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return await ExportZip.ReadAsync(response);
    }

    [Test]
    public async Task ExportJourney_WhenPersonCorrectsAndRemoves_ShouldExportBothLinesWithAudio()
    {
        var (person, id) = await JoinedWithToneAsync();
        using var _ = person;
        Clock.Advance(TimeSpan.FromMinutes(1));
        await CorrectAsync(person, id, 0, WRITTEN_0, HEARD_0);
        Clock.Advance(TimeSpan.FromMinutes(1));
        await CorrectAsync(person, id, 1, string.Empty, HEARD_1);

        // The same person only changes punctuation on a second recording: nothing of it is exported.
        var punctuationOnly = await RecordingWithToneAsync(person);
        Clock.Advance(TimeSpan.FromMinutes(1));
        await CorrectAsync(person, punctuationOnly, 0, HEARD_0.Replace("roadmap.", "roadmap!", StringComparison.Ordinal), HEARD_0);

        var page = await PageAsync();
        var export = page.Export.ShouldNotBeNull();
        export.Lines.ShouldBe(2);
        export.SummaryLabel.ShouldBe("2 corrected lines · 1 min of audio · 1 person");

        var zip = await ZipAsync();
        zip.Names.ShouldBe(["audio/r0001-l0000.wav", "audio/r0001-l0001.wav", "manifest.jsonl", "export.json"]);
        zip.Manifest.Count.ShouldBe(2);

        var first = zip.Manifest[0];
        first["line"]!.GetValue<int>().ShouldBe(0);
        first["text"]!.GetValue<string>().ShouldBe(WRITTEN_0);
        first["heard_text"]!.GetValue<string>().ShouldBe(HEARD_0);
        var firstChange = first["changes"]!.AsArray().ShouldHaveSingleItem()!;
        firstChange["kind"]!.GetValue<string>().ShouldBe("misheard");

        var second = zip.Manifest[1];
        second["line"]!.GetValue<int>().ShouldBe(1);
        second["text"]!.GetValue<string>().ShouldBe(string.Empty);
        second["heard_text"]!.GetValue<string>().ShouldBe(HEARD_1);
        second["changes"]!.AsArray().ShouldHaveSingleItem()!["kind"]!.GetValue<string>().ShouldBe("removed");

        SecondsOf(zip.Wavs["audio/r0001-l0000.wav"]).ShouldBe(LINE_0_SECONDS, CLIP_TOLERANCE_SECONDS);
        SecondsOf(zip.Wavs["audio/r0001-l0001.wav"]).ShouldBe(LINE_1_SECONDS, CLIP_TOLERANCE_SECONDS);
        zip.Manifest.Select(m => m["recording"]!.GetValue<string>()).Distinct().ShouldBe(["r0001"]);

        zip.Summary["lines"]!.GetValue<int>().ShouldBe(2);
        zip.Summary["recordings"]!.GetValue<int>().ShouldBe(1);
        zip.Summary["people"]!.GetValue<int>().ShouldBe(1);
        zip.Summary["left_out"]!.AsArray().ShouldBeEmpty();
    }

    [Test]
    public async Task ExportJourney_WhenPersonUndoes_ShouldDropTheLine()
    {
        var (person, id) = await JoinedWithToneAsync();
        using var _ = person;
        Clock.Advance(TimeSpan.FromMinutes(1));
        var corrected = await CorrectAsync(person, id, 0, WRITTEN_0, HEARD_0);
        (await PageAsync()).Export.ShouldNotBeNull().Lines.ShouldBe(1);

        Clock.Advance(TimeSpan.FromMinutes(1));
        (await person.PostAsync($"/api/recordings/{id}/corrections/{corrected.CorrectionId}/undo", null)).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await PageAsync()).Export.ShouldNotBeNull().Lines.ShouldBe(0);
        var zip = await ZipAsync();
        zip.Names.ShouldBe(["manifest.jsonl", "export.json"]);
        zip.Summary["lines"]!.GetValue<int>().ShouldBe(0);
    }

    [Test]
    public async Task ExportJourney_WhenPersonLeaves_ShouldExportNothing()
    {
        var (person, id) = await JoinedWithToneAsync();
        using var _ = person;
        Clock.Advance(TimeSpan.FromMinutes(1));
        await CorrectAsync(person, id, 0, WRITTEN_0, HEARD_0);
        (await PageAsync()).Export.ShouldNotBeNull().Lines.ShouldBe(1);

        (await person.PutAsJsonAsync("/api/settings/improve-transcription", new SetImproveTranscriptionRequest(false))).EnsureSuccessStatusCode();

        (await PageAsync()).Export.ShouldNotBeNull().Lines.ShouldBe(0);
        var zip = await ZipAsync();
        zip.Manifest.ShouldBeEmpty();
        zip.Summary["lines"]!.GetValue<int>().ShouldBe(0);
        zip.Summary["people"]!.GetValue<int>().ShouldBe(0);
    }

    [Test]
    public async Task ExportJourney_WhenServerSwitchOff_ShouldAnswer409()
    {
        var (person, id) = await JoinedWithToneAsync();
        using var _ = person;
        Clock.Advance(TimeSpan.FromMinutes(1));
        await CorrectAsync(person, id, 0, WRITTEN_0, HEARD_0);

        await WithServerSwitchAsync(false, async () =>
        {
            var response = await Client.GetAsync("/api/admin/corrections/export?days=90");
            response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
            (await response.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>().ShouldBe("improve_transcription_off");
            (await PageAsync()).Export.ShouldBeNull();
        });
    }

    [Test]
    public async Task ExportJourney_WhenNotAdmin_ShouldAnswer403()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("export-journey-not-admin@example.test"));

        var response = await person.GetAsync("/api/admin/corrections/export?days=90");

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>().ShouldBe("admins_only");
    }
}
