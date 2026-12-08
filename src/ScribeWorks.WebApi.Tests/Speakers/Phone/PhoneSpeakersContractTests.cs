using System.Net;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Tests.Speakers.Phone;

// The black-box contract of C5 and C6 through HTTP only. Red until the server-accept task (SCR-861 wave 1) stores and applies the
// phone's speakers; the create path does not read the block yet. They pin what it must do, from the goldens.
[TestFixture]
public class PhoneSpeakersContractTests : PhoneSpeakersFixture
{
    private static readonly int?[] GoldenSegmentSpeakers = [1, 2, 3, 1, 2, 4];

    [Test]
    public async Task Create_WithSpeakers_ShouldShowFourSpeakersDoneFromThePhone()
    {
        var id = await CreateWithPhoneSpeakersAsync("contract-create");

        var page = await PageAsync(id);

        var speakers = page["speakers"]!;
        speakers["state"]!.GetValue<string>().ShouldBe("done");
        speakers["source"]!.GetValue<string>().ShouldBe("phone");
        speakers["rows"]!.AsArray().Count.ShouldBe(4);
    }

    [Test]
    public async Task Create_WithSpeakers_ShouldGiveEachLineTheSpeakerTheGoldenSays()
    {
        var id = await CreateWithPhoneSpeakersAsync("contract-lines");

        var page = await PageAsync(id);

        LineNumbers(page).ShouldBe(GoldenSegmentSpeakers);
    }

    [Test]
    public async Task Create_WithSpeakers_ShouldKeepTheNames()
    {
        var id = await CreateWithPhoneSpeakersAsync("contract-names");

        var page = await PageAsync(id);

        page["speakers"]!["rows"]!.AsArray().Select(r => r!["name"]?.GetValue<string>()).Where(n => n != null).Order()
            .ShouldBe(["Lena Fischer", "Mara Okafor"]);
    }

    [Test]
    public async Task Audio_WhenItFollowsASpeakersCreate_ShouldQueueNoJob()
    {
        var id = await CreateWithPhoneSpeakersAsync("contract-audio");

        (await PutAudioAsync(Client, id, new byte[2048])).EnsureSuccessStatusCode();

        var page = await PageAsync(id);
        page["speakers"]!["state"]!.GetValue<string>().ShouldBe("done");
        Diarizer.Calls.Count(c => c.AudioPath.Contains(id.ToString("N"))).ShouldBe(0);
    }

    [Test]
    public async Task Put_WithTheC6Golden_ShouldKeepTheNamesAndApplyTheGivenSegments()
    {
        var id = await CreateWithPhoneSpeakersAsync("contract-put");

        var response = await PutPhoneSpeakersAsync(id, PutBody());

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var page = await PageAsync(id);
        LineNumbers(page).ShouldBe(new int?[] { 1, 1, 2, 2, 3, 3 });
        page["speakers"]!["rows"]!.AsArray().Select(r => r!["name"]?.GetValue<string>()).Where(n => n != null).Order()
            .ShouldBe(["Lena Fischer", "Mara Okafor"]);
    }

    private async Task<JsonNode> PageAsync(Guid id)
    {
        var response = await Client.GetAsync($"/api/recordings/{id}");
        response.EnsureSuccessStatusCode();
        return (await JsonOf(response))!;
    }

    // Each line's speaker number, in line order, read through the view's rows.
    private static int?[] LineNumbers(JsonNode page)
    {
        var numbers = page["speakers"]!["rows"]!.AsArray().ToDictionary(r => r!["id"]!.GetValue<string>(), r => r!["number"]!.GetValue<int>());
        return page["segments"]!.AsArray().OrderBy(s => s!["index"]!.GetValue<int>())
            .Select(s => s!["speakerId"]?.GetValue<string>() is { } speakerId ? numbers[speakerId] : (int?)null).ToArray();
    }
}
