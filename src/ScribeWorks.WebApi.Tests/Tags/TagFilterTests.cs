using System.Net;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Tests.Summaries;

namespace ScribeWorks.WebApi.Tests.Tags;

// C3, C4: GET /api/recordings?tag=<id> and the tags on each row.
[TestFixture]
public class TagFilterTests : TagsFixture
{
    private static async Task<JsonNode> ListAsync(HttpClient person, string query) => (await JsonOf(await person.GetAsync($"/api/recordings{query}")))!;

    private static Guid[] IdsOf(JsonNode page) => [.. page["rows"]!.AsArray().Select(r => r!["id"]!.GetValue<Guid>())];

    [Test]
    public async Task List_WithATag_ShouldGiveOnlyMyRecordingsWithIt()
    {
        using var person = await NewPersonAsync();
        var hiring = await TagKit.AddAsync(person, "Hiring");
        var board = await TagKit.AddAsync(person, "Board");
        var both = await UploadAsync(person);
        var hiringOnly = await UploadAsync(person);
        var boardOnly = await UploadAsync(person);
        var untagged = await UploadAsync(person);
        await TagKit.PutOnAsync(person, both, hiring);
        await TagKit.PutOnAsync(person, both, board);
        await TagKit.PutOnAsync(person, hiringOnly, hiring);
        await TagKit.PutOnAsync(person, boardOnly, board);
        var removed = await UploadAsync(person);
        await TagKit.PutOnAsync(person, removed, hiring);
        (await person.DeleteAsync($"/api/recordings/{removed}/tags/{hiring}")).EnsureSuccessStatusCode();

        var page = await ListAsync(person, $"?tag={hiring}");

        IdsOf(page).ShouldBe([both, hiringOnly], ignoreOrder: true);
        IdsOf(await ListAsync(person, "")).ShouldContain(untagged);
        page["rows"]!.AsArray().Select(r => r!["tags"]!.AsArray().Count).OrderBy(c => c).ShouldBe([1, 2]);
    }

    [Test]
    public async Task WithADeletedOrUnknownOrBadId_ShouldIgnoreIt()
    {
        using var person = await NewPersonAsync();
        using var other = await NewPersonAsync();
        var gone = await TagKit.AddAsync(person, "Gone");
        var theirs = await TagKit.AddAsync(other, "Theirs");
        var a = await UploadAsync(person);
        var b = await UploadAsync(person);
        await TagKit.PutOnAsync(person, a, gone);
        (await person.DeleteAsync($"/api/tags/{gone}")).EnsureSuccessStatusCode();

        foreach (var tag in new[] { gone.ToString(), Guid.NewGuid().ToString(), theirs.ToString(), "not-an-id", "" })
        {
            var response = await person.GetAsync($"/api/recordings?tag={tag}");
            response.StatusCode.ShouldBe(HttpStatusCode.OK, tag);
            IdsOf((await JsonOf(response))!).ShouldBe([a, b], ignoreOrder: true, tag);
        }
    }

    [Test]
    public async Task OwnerAll_WithATag_ShouldLeaveOutOthers()
    {
        using var person = await NewPersonAsync();
        using var other = await NewPersonAsync();
        var tag = await TagKit.AddAsync(person, "Hiring");
        var mine = await UploadAsync(person);
        var theirs = await UploadAsync(other);
        await TagKit.PutOnAsync(person, mine, tag);
        (await ShareAsync(other, theirs, await IdOfAsync(person))).EnsureSuccessStatusCode();
        (await OpenAsViewerAsync(person, theirs)).EnsureSuccessStatusCode();

        IdsOf(await ListAsync(person, "?owner=all")).ShouldBe([mine, theirs], ignoreOrder: true);
        IdsOf(await ListAsync(person, $"?owner=all&tag={tag}")).ShouldBe([mine]);
    }

    [Test]
    public async Task OwnerOthers_WithATag_ShouldIgnoreIt()
    {
        using var person = await NewPersonAsync();
        using var other = await NewPersonAsync();
        var tag = await TagKit.AddAsync(person, "Hiring");
        var theirs = await UploadAsync(other);
        (await ShareAsync(other, theirs, await IdOfAsync(person))).EnsureSuccessStatusCode();
        (await OpenAsViewerAsync(person, theirs)).EnsureSuccessStatusCode();

        var without = await ListAsync(person, "?owner=others");
        var with = await ListAsync(person, $"?owner=others&tag={tag}");

        IdsOf(with).ShouldBe([theirs]);
        with.ToJsonString().ShouldBe(without.ToJsonString());
    }

    [Test]
    public async Task OthersRows_ShouldHaveNullTags()
    {
        using var person = await NewPersonAsync();
        using var other = await NewPersonAsync();
        var mine = await UploadAsync(person);
        var theirs = await UploadAsync(other);
        await TagKit.PutOnAsync(other, theirs, await TagKit.AddAsync(other, "Zq private"));
        (await ShareAsync(other, theirs, await IdOfAsync(person))).EnsureSuccessStatusCode();
        (await OpenAsViewerAsync(person, theirs)).EnsureSuccessStatusCode();

        (await person.GetStringAsync("/api/recordings?owner=all")).ShouldNotContain("Zq private");
        var rows = (await ListAsync(person, "?owner=all"))["rows"]!.AsArray().ToDictionary(r => r!["id"]!.GetValue<Guid>());

        rows[mine]!["tags"]!.AsArray().ShouldBeEmpty();
        rows[theirs]!.AsObject().ContainsKey("tags").ShouldBeTrue();
        rows[theirs]!["tags"].ShouldBeNull();
    }

    [Test]
    public async Task WithQAndSummary_ShouldCombineAll()
    {
        using var person = await NewPersonAsync();
        var tag = await TagKit.AddAsync(person, "Hiring");
        var seed = new SummarySeed(Factory.Services, Clock);
        var hit = await UploadAsync(person);
        var noSummary = await UploadAsync(person);
        var wrongText = await UploadAsync(person);
        var untagged = await UploadAsync(person);
        foreach (var (id, text) in new[] { (hit, "pomegranates"), (wrongText, "kumquats"), (untagged, "pomegranates") })
        {
            await seed.SummaryAsync(id, new SummarySpec { TemplateName = "Meeting", Versions = [new SpecVersion($"## Overview\nAbout {text}.\n")] });
        }
        foreach (var id in new[] { hit, noSummary, wrongText })
        {
            await TagKit.PutOnAsync(person, id, tag);
        }

        IdsOf(await ListAsync(person, $"?tag={tag}&q=pomegranates&summary=has")).ShouldBe([hit]);
        IdsOf(await ListAsync(person, $"?tag={tag}&summary=none")).ShouldBe([noSummary]);
    }
}
