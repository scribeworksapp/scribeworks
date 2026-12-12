using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Speakers;

namespace ScribeWorks.WebApi.Tests.Recordings;

[TestFixture]
public class RecordingLanguagesTests : SpeakersFixture
{
    private static CreateRecordingRequest Golden(string externalId)
        => JsonSerializer.Deserialize<CreateRecordingRequest>(Contracts.Golden.Load("recordings/create-request-languages.json").ToJsonString(), JsonSerializerOptions.Web)! with
        {
            ExternalId = externalId,
            CopiedAt = new DateTimeOffset(2026, 12, 5, 8, 12, 0, TimeSpan.FromHours(7)),
            TranscribedAt = new DateTimeOffset(2026, 12, 5, 8, 29, 0, TimeSpan.FromHours(7)),
        };

    private static JsonObject LanguagesOf(JsonNode? page) => page!["languages"]!.AsObject();

    private static async Task<JsonNode?> PageAsync(HttpClient client, Guid id) => await JsonOf(await client.GetAsync($"/api/recordings/{id}"));

    [Test]
    public async Task Page_WhenMixed_ShouldMatchTheLanguagesGoldenAndTagTheThaiLines()
    {
        var id = await CreateAsync(Client, Golden("lang-mixed"));
        await PutAudioAsync(Client, id, new byte[2048]);

        var body = await PageAsync(Client, id);

        ContractShape.AssertMatches(body, "recordings/recording-page-languages.json");
        var languages = LanguagesOf(body);
        languages["label"]!.GetValue<string>().ShouldBe("English, Thai");
        languages["mixed"]!.GetValue<bool>().ShouldBeTrue();
        languages["mainLabel"]!.GetValue<string>().ShouldBe("English");
        languages["heardLabel"]!.GetValue<string>().ShouldStartWith("Heard: English ");
        languages["heardLabel"]!.GetValue<string>().ShouldContain(" · Thai ");
        var spans = languages["spans"]!.AsArray();
        spans.Select(s => s!["timeLabel"]!.GetValue<string>()).ShouldBe(["0:00", "12:47"]);
        spans.Select(s => s!["label"]!.GetValue<string>()).ShouldBe(["English and Thai", "English only"]);
        spans.Select(s => s!["shortLabel"]!.GetValue<string>()).ShouldBe(["EN + TH", "EN"]);
        body!["segments"]!.AsArray().Select(s => s!["languageTag"]?.GetValue<string>()).ShouldBe(["TH", null, null, "TH"]);
    }

    [Test]
    public async Task Page_WhenViewer_ShouldSeeTheSameLanguages()
    {
        var id = await CreateAsync(Client, Golden("lang-viewer"));
        using var viewer = ClientFor(await TestUsers.ApprovedAsync("lang-viewer@example.test"));
        (await ShareAsync(Client, id, await UserIdOfAsync(Client, "lang-viewer@example.test"))).EnsureSuccessStatusCode();

        var owner = await PageAsync(Client, id);
        var seen = await PageAsync(viewer, id);

        seen!["access"]!.GetValue<string>().ShouldBe("viewer");
        seen["languages"]!.ToJsonString().ShouldBe(owner!["languages"]!.ToJsonString());
        seen["segments"]!.AsArray().Select(s => s!["languageTag"]?.GetValue<string>()).ShouldBe(["TH", null, null, "TH"]);
    }

    [Test]
    public async Task Page_WhenNoLanguagesSent_ShouldHaveNullLanguagesAndNoTags()
    {
        var id = await CreateAsync(Client, NewRequest("lang-none"));

        var body = await PageAsync(Client, id);

        body!["languages"].ShouldBeNull();
        body["segments"]!.AsArray().ShouldAllBe(s => s!["languageTag"] == null);
    }

    [Test]
    public async Task Page_WhenOnlyThai_ShouldNotBeMixedAndHaveNoTags()
    {
        var request = NewRequest("lang-thai") with
        {
            Language = "th",
            Languages = [new LanguageSpanInput(0, ["th"])],
            Segments = [new SegmentInput(0, 4200, "สวัสดีทุกคน", Language: "th"), new SegmentInput(4200, 9800, "ผมจะรับเรื่องนี้เอง", Language: "th")],
        };
        var id = await CreateAsync(Client, request);

        var body = await PageAsync(Client, id);

        var languages = LanguagesOf(body);
        languages["label"]!.GetValue<string>().ShouldBe("Thai");
        languages["mixed"]!.GetValue<bool>().ShouldBeFalse();
        languages["heardLabel"]!.GetValue<string>().ShouldBe("Heard: Thai 100% of the words");
        languages["spans"]![0]!["label"]!.GetValue<string>().ShouldBe("Thai");
        body!["segments"]!.AsArray().ShouldAllBe(s => s!["languageTag"] == null);
    }

    [Test]
    public async Task Page_WhenSpeakersAreSeeded_ShouldKeepTheSameTags()
    {
        var id = await CreateAsync(Client, Golden("lang-speakers"));
        await SeedSpeakersAsync(id, (1, "Ann", [0, 1]), (2, null, [2, 3]));

        var body = await PageAsync(Client, id);

        body!["segments"]!.AsArray().Select(s => s!["languageTag"]?.GetValue<string>()).ShouldBe(["TH", null, null, "TH"]);
        body["segments"]![0]!["speakerId"].ShouldNotBeNull();
    }

    [Test]
    public async Task Page_WhenNoLineHasALanguage_ShouldNameWhatWasOn()
    {
        var id = await CreateAsync(Client, NewRequest("lang-spans-only") with { Languages = [new LanguageSpanInput(0, []), new LanguageSpanInput(60_000, ["en", "th", "ko"])] });

        var languages = LanguagesOf(await PageAsync(Client, id));

        languages["label"]!.GetValue<string>().ShouldBe("English, Thai, Korean");
        languages["mixed"]!.GetValue<bool>().ShouldBeFalse();
        languages["heardLabel"].ShouldBeNull();
        languages["spans"]!.AsArray().Select(s => s!["label"]!.GetValue<string>()).ShouldBe(["Any language", "English, Thai and Korean"]);
        languages["spans"]!.AsArray().Select(s => s!["shortLabel"]!.GetValue<string>()).ShouldBe(["Any", "EN + TH + KO"]);
    }
}
