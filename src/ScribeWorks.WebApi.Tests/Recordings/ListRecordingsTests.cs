using System.Net;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Recordings;

[TestFixture]
public class ListRecordingsTests : RecordingsFixture
{
    [Test]
    public async Task List_WhenNoRecordings_ShouldBeEmpty()
    {
        using var newcomer = ClientFor(await TestUsers.ApprovedAsync("list-empty@example.test"));

        var response = await newcomer.GetAsync("/api/recordings");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await JsonOf(response);
        ContractShape.AssertMatches(body, "recordings/recordings-page-empty.json");
        body!["isEmpty"]!.GetValue<bool>().ShouldBeTrue();
        body["rows"]!.AsArray().ShouldBeEmpty();
        body["total"]!.GetValue<int>().ShouldBe(0);
    }

    [Test]
    public async Task List_WhenRecordings_ShouldSumTheirDurationsForTheCallerOnly()
    {
        using var owner = ClientFor(await TestUsers.ApprovedAsync("list-total-owner@example.test"));
        using var other = ClientFor(await TestUsers.ApprovedAsync("list-total-other@example.test"));
        await CreateAsync(owner, NewRequest("total-a"));
        await CreateAsync(owner, NewRequest("total-b"));
        await CreateAsync(other, NewRequest("total-c"));

        var body = await JsonOf(await owner.GetAsync("/api/recordings"));

        body!["totalDurationMs"]!.GetValue<long>().ShouldBe(2 * 3_723_000);
    }

    [Test]
    public async Task List_WhenOtherUsersRecordings_ShouldNotShowThem()
    {
        using var owner = ClientFor(await TestUsers.ApprovedAsync("list-owner@example.test"));
        using var other = ClientFor(await TestUsers.ApprovedAsync("list-other@example.test"));
        var id = await CreateAsync(owner, NewRequest("list-owned"));

        var body = await JsonOf(await other.GetAsync("/api/recordings"));

        body!["rows"]!.AsArray().ShouldBeEmpty();
        body["isEmpty"]!.GetValue<bool>().ShouldBeTrue();
        (await other.GetAsync($"/api/recordings/{id}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task List_WhenSearchAndSource_ShouldFilter()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("list-filter@example.test"));
        await CreateAsync(person, NewRequest("a", "plaud", "Weekly Sync"));
        await CreateAsync(person, NewRequest("b", "mic", "Weekly Notes", phoneName: null));
        await CreateAsync(person, NewRequest("c", "mic", "Shopping list", phoneName: null));
        await PutAudioAsync(person, await CreateAsync(person, NewRequest("d", "file", "Voice note.m4a")), [1]);

        var all = await JsonOf(await person.GetAsync("/api/recordings"));
        var search = await JsonOf(await person.GetAsync("/api/recordings?q=weekly"));
        var source = await JsonOf(await person.GetAsync("/api/recordings?source=mic"));
        var both = await JsonOf(await person.GetAsync("/api/recordings?q=weekly&source=mic"));
        var none = await JsonOf(await person.GetAsync("/api/recordings?q=nothing"));

        ContractShape.AssertMatches(all, "recordings/recordings-page.json");
        all!["total"]!.GetValue<int>().ShouldBe(4);
        TitlesOf(search).ShouldBe(["Weekly Sync", "Weekly Notes"], ignoreOrder: true);
        TitlesOf(source).ShouldBe(["Weekly Notes", "Shopping list"], ignoreOrder: true);
        TitlesOf(both).ShouldBe(["Weekly Notes"]);
        none!["total"]!.GetValue<int>().ShouldBe(0);
        none["isEmpty"]!.GetValue<bool>().ShouldBeFalse();
        none["sources"]!.AsArray().Count.ShouldBe(3);
        var mic = source!["sources"]!.AsArray().Single(s => s!["kind"]!.GetValue<string>() == "mic")!;
        mic["count"]!.GetValue<int>().ShouldBe(2);
        mic["label"]!.GetValue<string>().ShouldBe("Phone mic");
        source["rows"]![0]!["phoneName"].ShouldBeNull();
        source["rows"]![0]!["hasAudio"]!.GetValue<bool>().ShouldBeFalse();
        source["rows"]![0]!["lengthLabel"]!.GetValue<string>().ShouldBe("1:02:03");
        source["rows"]![0]!["recordedLabel"]!.GetValue<string>().ShouldBe("5 Dec 2026, 07:15");
    }

    [Test]
    public async Task RecordingList_WhenSearchDiffersInCase_ShouldFindTheRecording()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("list-case@example.test"));
        await CreateAsync(person, NewRequest("case", "plaud", "Quarterly Review"));

        TitlesOf(await JsonOf(await person.GetAsync("/api/recordings?q=QUARTERLY"))).ShouldBe(["Quarterly Review"]);
    }

    [Test]
    public async Task List_WhenUnknownSource_ShouldReturn400()
    {
        (await Client.GetAsync("/api/recordings?source=tape")).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    private static string[] TitlesOf(System.Text.Json.Nodes.JsonNode? page)
        => page!["rows"]!.AsArray().Select(r => r!["title"]!.GetValue<string>()).ToArray();
}
