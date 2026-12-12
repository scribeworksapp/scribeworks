using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Tests.Recordings;

[TestFixture]
public class CreateRecordingLanguagesTests : RecordingsFixture
{
    [Test]
    public async Task Create_WhenSpansAndLineLanguagesSent_ShouldStoreThemInLowerCase()
    {
        var request = NewRequest("languages-stored") with
        {
            Languages = [new LanguageSpanInput(0, ["EN", "th"]), new LanguageSpanInput(60_000, ["Th"]), new LanguageSpanInput(120_000, [])],
            Segments = [new SegmentInput(0, 4200, "Okay.", Language: "EN"), new SegmentInput(4200, 9800, "สวัสดี", Language: "th"), new SegmentInput(9800, 12000, "Fine.")],
        };

        var id = await CreateAsync(Client, request);

        var (recording, segments) = await StoredAsync(id);
        recording.Languages.ShouldNotBeNull();
        recording.Languages.Select(s => s.FromMs).ShouldBe([0L, 60_000, 120_000]);
        recording.Languages[0].Codes.ShouldBe(["en", "th"]);
        recording.Languages[1].Codes.ShouldBe(["th"]);
        recording.Languages[2].Codes.ShouldBeEmpty();
        segments.Select(s => s.Language).ShouldBe(["en", "th", null]);
    }

    [Test]
    public async Task Create_WhenNoLanguagesSent_ShouldStoreNull()
    {
        var id = await CreateAsync(Client, NewRequest("languages-absent"));

        var (recording, segments) = await StoredAsync(id);
        recording.Languages.ShouldBeNull();
        segments.ShouldAllBe(s => s.Language == null);
    }

    [Test]
    public async Task Create_WhenLanguagesEmpty_ShouldStoreNull()
    {
        var id = await CreateAsync(Client, NewRequest("languages-empty") with { Languages = [] });

        (await StoredAsync(id)).Recording.Languages.ShouldBeNull();
    }

    [Test]
    public async Task Create_WhenLanguagesLeftOut_ShouldNotWriteTheKeys()
    {
        var json = System.Text.Json.JsonSerializer.Serialize(NewRequest("keys-left-out"), System.Text.Json.JsonSerializerOptions.Web);

        json.ShouldNotContain("languages");
        json.ShouldNotContain("\"language\":null");
    }

    [Test]
    public async Task Create_WhenMoreThan200Spans_ShouldReturn400WithFieldLanguages()
    {
        var spans = Enumerable.Range(0, 201).Select(i => new LanguageSpanInput(i * 1000L, ["en"])).ToList();

        (await RejectedFieldAsync("spans-many", spans)).ShouldBe("languages");
    }

    [Test]
    public async Task Create_When200Spans_ShouldStoreThem()
    {
        var spans = Enumerable.Range(0, 200).Select(i => new LanguageSpanInput(i * 1000L, ["en"])).ToList();

        var id = await CreateAsync(Client, NewRequest("spans-max") with { Languages = spans });

        (await StoredAsync(id)).Recording.Languages!.Count.ShouldBe(200);
    }

    [Test]
    public async Task Create_WhenMoreThan33Codes_ShouldReturn400WithFieldLanguages()
    {
        var codes = Enumerable.Range(0, 34).Select(i => $"a{(char)('a' + (i % 26))}{(char)('a' + (i / 26))}").ToList();

        (await RejectedFieldAsync("codes-many", [new LanguageSpanInput(0, codes)])).ShouldBe("languages");
    }

    [Test]
    public async Task Create_When33Codes_ShouldStoreThem()
    {
        var codes = Enumerable.Range(0, 33).Select(i => $"a{(char)('a' + (i % 26))}{(char)('a' + (i / 26))}").ToList();

        var id = await CreateAsync(Client, NewRequest("codes-max") with { Languages = [new LanguageSpanInput(0, codes)] });

        (await StoredAsync(id)).Recording.Languages![0].Codes.Count.ShouldBe(33);
    }

    [TestCase("e")]
    [TestCase("abcdefghi")]
    [TestCase("e1")]
    [TestCase("en-US")]
    [TestCase("")]
    public async Task Create_WhenACodeIsNotTwoToEightLetters_ShouldReturn400WithFieldLanguages(string code)
    {
        (await RejectedFieldAsync("code-bad", [new LanguageSpanInput(0, [code])])).ShouldBe("languages");
    }

    [Test]
    public async Task Create_WhenTheFirstSpanDoesNotStartAtZero_ShouldReturn400WithFieldLanguages()
    {
        (await RejectedFieldAsync("first-late", [new LanguageSpanInput(1000, ["en"])])).ShouldBe("languages");
    }

    [Test]
    public async Task Create_WhenSpanTimesDoNotAscend_ShouldReturn400WithFieldLanguages()
    {
        (await RejectedFieldAsync("order", [new LanguageSpanInput(0, ["en"]), new LanguageSpanInput(5000, ["th"]), new LanguageSpanInput(4000, ["en"])])).ShouldBe("languages");
    }

    [Test]
    public async Task Create_WhenTwoSpansStartTogether_ShouldReturn400WithFieldLanguages()
    {
        (await RejectedFieldAsync("same-time", [new LanguageSpanInput(0, ["en"]), new LanguageSpanInput(0, ["th"])])).ShouldBe("languages");
    }

    [Test]
    public async Task Create_WhenASpanStartsPastDuration_ShouldReturn400WithFieldLanguages()
    {
        (await RejectedFieldAsync("past-end", [new LanguageSpanInput(0, ["en"]), new LanguageSpanInput(3_723_001, ["th"])])).ShouldBe("languages");
    }

    [Test]
    public async Task Create_WhenASpanStartsAtDuration_ShouldStoreIt()
    {
        var id = await CreateAsync(Client, NewRequest("at-end") with { Languages = [new LanguageSpanInput(0, ["en"]), new LanguageSpanInput(3_723_000, ["th"])] });

        (await StoredAsync(id)).Recording.Languages!.Count.ShouldBe(2);
    }

    [TestCase("e")]
    [TestCase("abcdefghi")]
    [TestCase("e1")]
    [TestCase("")]
    public async Task Create_WhenALineLanguageIsNotTwoToEightLetters_ShouldReturn400WithFieldSegments(string language)
    {
        var request = NewRequest($"line-{language}") with { Segments = [new SegmentInput(0, 4200, "Okay.", Language: language)] };

        var response = await Client.PostAsJsonAsync("/api/recordings", request);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await JsonOf(response))!["field"]!.GetValue<string>().ShouldBe("segments");
    }

    private async Task<string?> RejectedFieldAsync(string externalId, IReadOnlyList<LanguageSpanInput> spans)
    {
        var response = await Client.PostAsJsonAsync("/api/recordings", NewRequest($"languages-{externalId}") with { Languages = spans });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        return (await JsonOf(response))!["field"]!.GetValue<string>();
    }

    private async Task<(Recording Recording, List<RecordingSegment> Segments)> StoredAsync(Guid id)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var recording = await db.Recordings.AsNoTracking().SingleAsync(r => r.Id == id);
        var segments = await db.RecordingSegments.AsNoTracking().Where(s => s.RecordingId == id).OrderBy(s => s.Index).ToListAsync();
        return (recording, segments);
    }
}
