using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Tests.Speakers;

// Split a line at a word (K3). Line 0 is "Okay, let's start with the roadmap." from 0 to 4200 ms; line 1 is
// "First item is the mobile release." from 4200 to 9800 ms. Both are speaker 1's.
[TestFixture]
public class SplitTests : SpeakersFixture
{
    private const int LET_S = 6;
    private const string FIRST = "Okay,";
    private const string SECOND = "let's start with the roadmap.";

    [Test]
    public async Task Split_ShouldKeepTheFirstPartAndAddTheSecondWithTheNextIndex()
    {
        var (id, two) = await CreateAsync("split-parts");

        var response = await SplitAsync(Client, id, 0, new { atChar = LET_S, toSpeakerId = two });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var segments = (await JsonOf(response))!["segments"]!.AsArray();
        segments.Count.ShouldBe(4);
        Line(segments, 0).ShouldBe((FIRST, 0, 700));
        Line(segments, 3).ShouldBe((SECOND, 700, 4200));
        var read = await ReadSpeakersAsync(id);
        read.Segments[3].Index.ShouldBe(3);
        read.Segments[3].HandNumber.ShouldBe(2);
        read.Segments[3].MachineNumber.ShouldBe(1);
        read.Segments[0].MachineNumber.ShouldBe(1);
        read.Segments[0].HandNumber.ShouldBeNull();
        read.Speakers.Count.ShouldBe(2);
    }

    [Test]
    public async Task Split_WhenTheLineHasALanguage_ShouldKeepItOnBothParts()
    {
        var (id, two) = await CreateAsync("split-language");
        // Line 1 is English and longer, so the Thai line is the one with a tag.
        await SetLineLanguageAsync(id, 0, "th");
        await SetLineLanguageAsync(id, 1, "en");

        var response = await SplitAsync(Client, id, 0, new { atChar = LET_S, toSpeakerId = two });

        var segments = (await JsonOf(response))!["segments"]!.AsArray();
        segments.Where(s => s!["languageTag"]?.GetValue<string>() == "TH").Select(s => s!["index"]!.GetValue<int>()).ShouldBe([0, 3], ignoreOrder: true);
    }

    [Test]
    public async Task Split_ToNull_ShouldGiveTheSecondPartANewSpeaker()
    {
        var (id, _) = await CreateAsync("split-new");

        (await SplitAsync(Client, id, 1, new { atChar = 6, toSpeakerId = (Guid?)null })).StatusCode.ShouldBe(HttpStatusCode.OK);

        var read = await ReadSpeakersAsync(id);
        read.Speakers.Select(s => s.Number).ShouldBe([1, 2, 3]);
        read.Segments[3].HandNumber.ShouldBe(3);
        read.Segments[3].MachineNumber.ShouldBe(1);
        read.Segments[1].HandNumber.ShouldBeNull();
    }

    [Test]
    public async Task Split_ShouldLeaveTheRecordingsWordCountUnchanged()
    {
        var (id, two) = await CreateAsync("split-words");
        var before = WordCount((await JsonOf(await Client.GetAsync($"/api/recordings/{id}")))!["segments"]!.AsArray());

        var response = await SplitAsync(Client, id, 1, new { atChar = 6, toSpeakerId = two });

        WordCount((await JsonOf(response))!["segments"]!.AsArray()).ShouldBe(before);
    }

    [TestCase(0)]
    [TestCase(35)]
    [TestCase(36)]
    [TestCase(-1)]
    [TestCase(8)]
    [TestCase(5)]
    public async Task Split_WhenAtCharIsZeroAtTheEndMidWordOrOutside_ShouldBe400(int atChar)
    {
        var (id, two) = await CreateAsync($"split-bad-{atChar}");
        var before = await ReadSpeakersAsync(id);

        var response = await SplitAsync(Client, id, 0, new { atChar, toSpeakerId = two });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("invalid_request");
        (await ReadSpeakersAsync(id)).Segments.ShouldBe(before.Segments);
    }

    [Test]
    public async Task Split_WhenAtCharIsMissingOrTheLineOrSpeakerIsUnknown_ShouldBe400AndChangeNothing()
    {
        var (id, two) = await CreateAsync("split-unknown");
        var before = await ReadSpeakersAsync(id);
        var calls = new (int Index, object Body)[]
        {
            (0, new { toSpeakerId = two }),
            (99, new { atChar = LET_S, toSpeakerId = two }),
            (0, new { atChar = LET_S, toSpeakerId = Guid.NewGuid() }),
        };

        foreach (var (index, body) in calls)
        {
            var response = await SplitAsync(Client, id, index, body);

            response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
            (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("invalid_request");
        }

        var after = await ReadSpeakersAsync(id);
        after.Segments.ShouldBe(before.Segments);
        after.Speakers.Count.ShouldBe(before.Speakers.Count);
    }

    [Test]
    public async Task Split_ASecondTime_ShouldSplitTheRightPart()
    {
        var (id, two) = await CreateAsync("split-twice");
        await SplitAsync(Client, id, 0, new { atChar = LET_S, toSpeakerId = two });

        // The second part is index 3: "let's start with the roadmap." from 700 ms. Cut it before "with".
        var response = await SplitAsync(Client, id, 3, new { atChar = 12, toSpeakerId = (Guid?)null });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var segments = (await JsonOf(response))!["segments"]!.AsArray();
        segments.Count.ShouldBe(5);
        Line(segments, 0).Text.ShouldBe(FIRST);
        Line(segments, 3).Text.ShouldBe("let's start");
        Line(segments, 4).Text.ShouldBe("with the roadmap.");
        Line(segments, 3).Start.ShouldBe(700);
        Line(segments, 3).End.ShouldBe(Line(segments, 4).Start);
        Line(segments, 4).End.ShouldBe(4200);
        var read = await ReadSpeakersAsync(id);
        read.Segments[4].Index.ShouldBe(4);
        read.Segments[4].HandNumber.ShouldBe(3);
        read.Segments[3].HandNumber.ShouldBe(2);
    }

    [Test]
    public async Task Split_WhenNotYours_ShouldBe404()
    {
        var (id, _) = await CreateAsync("split-not-yours");
        using var other = ClientFor(await TestUsers.ApprovedAsync("split-other@example.test"));

        var response = await SplitAsync(other, id, 0, new { atChar = LET_S, toSpeakerId = (Guid?)null });

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await ReadSpeakersAsync(id)).Segments.Count.ShouldBe(3);
    }

    [TestCase(SpeakersState.Queued)]
    [TestCase(SpeakersState.Running)]
    public async Task Split_WhenBusy_ShouldBe409(SpeakersState state)
    {
        var (id, _) = await CreateAsync($"split-busy-{state}");
        await SetStateAsync(id, state, 10);

        var response = await SplitAsync(Client, id, 0, new { atChar = LET_S, toSpeakerId = (Guid?)null });

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("speakers_busy");
        (await ReadSpeakersAsync(id)).Segments.Count.ShouldBe(3);
    }

    private static Task<HttpResponseMessage> SplitAsync(HttpClient client, Guid id, int index, object body)
        => client.PostAsJsonAsync($"/api/recordings/{id}/segments/{index}/split", body);

    private static (string Text, long Start, long End) Line(JsonArray segments, int index)
    {
        var line = segments.Single(s => s!["index"]!.GetValue<int>() == index)!;
        return (line["text"]!.GetValue<string>(), line["startMs"]!.GetValue<long>(), line["endMs"]!.GetValue<long>());
    }

    private static int WordCount(JsonArray segments)
        => segments.Sum(s => s!["text"]!.GetValue<string>().Split(' ', StringSplitOptions.RemoveEmptyEntries).Length);

    private async Task<(Guid Id, Guid TwoId)> CreateAsync(string externalId)
    {
        var id = await CreateAsync(Client, NewRequest(externalId));
        await SeedSpeakersAsync(id, (1, "Mara", [0, 1]), (2, null, [2]));
        return (id, (await ReadSpeakersAsync(id)).Speakers.Single(s => s.Number == 2).Id);
    }
}
