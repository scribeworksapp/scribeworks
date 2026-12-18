using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Tags.Contracts;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Tags;

// C2: the tags endpoints through HTTP.
[TestFixture]
public class TagsApiTests : TagsFixture
{
    private const string TAGS = "/api/tags";

    private static JsonNode WithoutIds(JsonNode node)
    {
        var copy = node.DeepClone();
        foreach (var row in copy["rows"]?.AsArray() ?? [])
        {
            row!["id"] = "<id>";
        }
        if (copy["id"] != null)
        {
            copy["id"] = "<id>";
        }
        return copy;
    }

    private static async Task<JsonNode> BodyAsync(HttpResponseMessage response) => (await response.Content.ReadFromJsonAsync<JsonNode>())!;

    [Test]
    public async Task List_ShouldMatchGoldenAndSortByNameIgnoringCase()
    {
        using var person = await NewPersonAsync();
        var golden = Golden.Load("tags/tags-page.json");
        var wanted = golden["rows"]!.AsArray().Select(r => (Name: (string)r!["name"]!, Description: (string)r["description"]!, Colour: (string)r["colour"]!, Count: (int)r["recordings"]!)).ToList();
        var ids = new Dictionary<string, Guid>();
        // Added backwards, with the first letters in the other case, so the sort is what puts them in order.
        foreach (var tag in Enumerable.Reverse(wanted))
        {
            ids[tag.Name] = await TagKit.AddAsync(person, tag.Name, tag.Description, tag.Colour);
        }
        var recordings = new List<Guid>();
        for (var i = 0; i < wanted.Max(w => w.Count); i++)
        {
            recordings.Add(await UploadAsync(person));
        }
        foreach (var tag in wanted)
        {
            foreach (var recording in recordings.Take(tag.Count))
            {
                await TagKit.PutOnAsync(person, recording, ids[tag.Name]);
            }
        }

        var page = await BodyAsync(await person.GetAsync(TAGS));

        JsonNode.DeepEquals(WithoutIds(page), golden).ShouldBeTrue(page.ToJsonString());
    }

    [Test]
    public async Task List_WhenThereAreNoTags_ShouldMatchGolden()
    {
        using var person = await NewPersonAsync();

        var page = await BodyAsync(await person.GetAsync(TAGS));

        JsonNode.DeepEquals(page, Golden.Load("tags/tags-page-empty.json")).ShouldBeTrue(page.ToJsonString());
    }

    [Test]
    public async Task List_ShouldSortByNameIgnoringCase()
    {
        using var person = await NewPersonAsync();
        foreach (var name in new[] { "beta", "Alpha", "gamma", "Delta" })
        {
            await TagKit.AddAsync(person, name);
        }

        var page = (await person.GetFromJsonAsync<TagsPageView>(TAGS))!;

        page.Rows.Select(r => r.Name).ShouldBe(["Alpha", "beta", "Delta", "gamma"]);
    }

    [Test]
    public async Task List_ShouldSortByTheKeyInOrdinalOrder()
    {
        using var person = await NewPersonAsync();
        foreach (var name in new[] { "AB", "a-b", "A B" })
        {
            await TagKit.AddAsync(person, name);
        }

        var page = (await person.GetFromJsonAsync<TagsPageView>(TAGS))!;

        page.Rows.Select(r => r.Name).ShouldBe(["A B", "a-b", "AB"]);
    }

    [Test]
    public async Task Post_ShouldMatchGolden()
    {
        using var person = await NewPersonAsync();

        var response = await person.PostAsJsonAsync(TAGS, Golden.Load("tags/tag-request.json"));

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        JsonNode.DeepEquals(WithoutIds(await BodyAsync(response)), Golden.Load("tags/tag-row.json")).ShouldBeTrue();
    }

    [Test]
    public async Task Post_ShouldTrimAndCollapseWhiteSpace()
    {
        using var person = await NewPersonAsync();

        var response = await person.PostAsJsonAsync(TAGS, new { name = "  Acme \r\n  rollout\t", description = " When it\n\napplies  here ", colour = "#5562D6" });

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var row = (await response.Content.ReadFromJsonAsync<TagRowView>())!;
        row.Name.ShouldBe("Acme rollout");
        row.Description.ShouldBe("When it applies here");
        row.Colour.ShouldBe("#5562d6");
    }

    public static IEnumerable<TestCaseData> Refusals()
    {
        yield return new TestCaseData("", "", "#5562d6", "Give the tag a name.", "name").SetName("Post_WithNoName");
        yield return new TestCaseData(" \n ", "", "#5562d6", "Give the tag a name.", "name").SetName("Post_WithOnlyWhiteSpaceForAName");
        yield return new TestCaseData(new string('a', 41), "", "#5562d6", "Use at most 40 characters.", "name").SetName("Post_WithANameOver40");
        yield return new TestCaseData("Plan, do", "", "#5562d6", "A tag name can't have a comma.", "name").SetName("Post_WithAComma");
        yield return new TestCaseData("Plan，do", "", "#5562d6", "A tag name can't have a comma.", "name").SetName("Post_WithAFullWidthComma");
        yield return new TestCaseData("Plan、do", "", "#5562d6", "A tag name can't have a comma.", "name").SetName("Post_WithAnIdeographicComma");
        yield return new TestCaseData(" nOne ", "", "#5562d6", "A tag can't be called \"None\".", "name").SetName("Post_CalledNoneInAnyCase");
        yield return new TestCaseData("Hiring", new string('d', 201), "#5562d6", "Use at most 200 characters.", "description").SetName("Post_WithADescriptionOver200");
        yield return new TestCaseData("Hiring", "", "5562d6", "Use # and six characters, such as #1d76db.", "colour").SetName("Post_WithAColourWithNoHash");
        yield return new TestCaseData("Hiring", "", "#5562d", "Use # and six characters, such as #1d76db.", "colour").SetName("Post_WithAShortColour");
        yield return new TestCaseData("Hiring", "", "#5562dg", "Use # and six characters, such as #1d76db.", "colour").SetName("Post_WithAColourThatIsNotHex");
    }

    [TestCaseSource(nameof(Refusals))]
    public async Task Post_WhenRefused_ShouldSayWhyAndWhichField(string name, string description, string colour, string message, string field)
    {
        using var person = await NewPersonAsync();

        var response = await person.PostAsJsonAsync(TAGS, new { name, description, colour });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var body = await BodyAsync(response);
        ((string)body["error"]!).ShouldBe(message);
        ((string)body["field"]!).ShouldBe(field);
        (await person.GetFromJsonAsync<TagsPageView>(TAGS))!.Rows.ShouldBeEmpty();
    }

    [Test]
    public async Task Post_WhenColourIsRefused_ShouldMatchGolden()
    {
        using var person = await NewPersonAsync();

        var response = await person.PostAsJsonAsync(TAGS, new { name = "Hiring", description = "", colour = "blue" });

        JsonNode.DeepEquals(await BodyAsync(response), Golden.Load("tags/error-colour.json")).ShouldBeTrue();
    }

    [Test]
    public async Task Post_WhenTheNameIsTaken_ShouldSayWhichSpellingExistsAndMatchGolden()
    {
        using var person = await NewPersonAsync();
        await TagKit.AddAsync(person, "Hiring");

        var response = await person.PostAsJsonAsync(TAGS, new { name = "  hIRING ", description = "", colour = "#5562d6" });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        JsonNode.DeepEquals(await BodyAsync(response), Golden.Load("tags/error-name-taken.json")).ShouldBeTrue();
    }

    [Test]
    public async Task Post_WhenTwoRequestsTakeTheSameNameAtOnce_ShouldAddOneAndRefuseTheOther()
    {
        using var person = await NewPersonAsync();

        var responses = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => person.PostAsJsonAsync(TAGS, new { name = "Race", description = "", colour = "#5562d6" })));

        responses.Count(r => r.StatusCode == HttpStatusCode.Created).ShouldBe(1);
        responses.Count(r => r.StatusCode == HttpStatusCode.BadRequest).ShouldBe(3);
        (await person.GetFromJsonAsync<TagsPageView>(TAGS))!.Rows.Count.ShouldBe(1);
    }

    [Test]
    public async Task Post_WhenAnotherPersonHasTheName_ShouldAddIt()
    {
        using var first = await NewPersonAsync();
        using var second = await NewPersonAsync();
        await TagKit.AddAsync(first, "Hiring");

        (await second.PostAsJsonAsync(TAGS, new { name = "Hiring", description = "", colour = "#5562d6" })).StatusCode.ShouldBe(HttpStatusCode.Created);
    }

    [Test]
    public async Task Post_WhenTheNameBelongsToADeletedTag_ShouldAddIt()
    {
        using var person = await NewPersonAsync();
        var old = await TagKit.AddAsync(person, "Hiring");
        (await person.DeleteAsync($"{TAGS}/{old}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var response = await person.PostAsJsonAsync(TAGS, new { name = "hiring", description = "", colour = "#5562d6" });

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        (await person.GetFromJsonAsync<TagsPageView>(TAGS))!.Rows.Select(r => r.Name).ShouldBe(["hiring"]);
    }

    [Test]
    public async Task Put_ShouldChangeTheTagAndKeepItsCount()
    {
        using var person = await NewPersonAsync();
        var id = await TagKit.AddAsync(person, "Hiring");
        await TagKit.PutOnAsync(person, await UploadAsync(person), id);

        var response = await person.PutAsJsonAsync($"{TAGS}/{id}", new { name = "Recruiting", description = "Interviews.", colour = "#1d76db" });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await response.Content.ReadFromJsonAsync<TagRowView>())!.ShouldBe(new TagRowView(id, "Recruiting", "Interviews.", "#1d76db", 1));
    }

    [Test]
    public async Task Put_WhenOnlyTheCaseOfItsOwnNameChanges_ShouldSave()
    {
        using var person = await NewPersonAsync();
        var id = await TagKit.AddAsync(person, "hiring");

        var response = await person.PutAsJsonAsync($"{TAGS}/{id}", new { name = "Hiring", description = "", colour = "#5562d6" });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await person.GetFromJsonAsync<TagsPageView>(TAGS))!.Rows.Single().Name.ShouldBe("Hiring");
    }

    [Test]
    public async Task Put_WhenTheNameIsAnotherOfItsOwners_ShouldBeRefused()
    {
        using var person = await NewPersonAsync();
        await TagKit.AddAsync(person, "Hiring");
        var other = await TagKit.AddAsync(person, "Budget");

        var response = await person.PutAsJsonAsync($"{TAGS}/{other}", new { name = "HIRING", description = "", colour = "#5562d6" });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        ((string)(await BodyAsync(response))["error"]!).ShouldBe("You already have a tag called Hiring.");
    }

    [Test]
    public async Task Post_WhenFull_ShouldBe409AndTheListSaysSo()
    {
        using var person = await NewPersonAsync();
        for (var i = 0; i < 49; i++)
        {
            await TagKit.AddAsync(person, $"Tag {i:00}");
        }
        (await person.GetFromJsonAsync<TagsPageView>(TAGS))!.FullLabel.ShouldBeNull();
        await TagKit.AddAsync(person, "Tag 49");

        var response = await person.PostAsJsonAsync(TAGS, new { name = "One more", description = "", colour = "#5562d6" });

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        var body = await BodyAsync(response);
        JsonNode.DeepEquals(body, Golden.Load("tags/error-full.json")).ShouldBeTrue();
        var page = (await person.GetFromJsonAsync<TagsPageView>(TAGS))!;
        page.CountLabel.ShouldBe("50 of 50 tags");
        page.FullLabel.ShouldBe((string)body["error"]!);
    }

    [Test]
    public async Task Post_WhenFullAndOneIsDeleted_ShouldAddAgain()
    {
        using var person = await NewPersonAsync();
        Guid? first = null;
        for (var i = 0; i < 50; i++)
        {
            var id = await TagKit.AddAsync(person, $"Tag {i:00}");
            first ??= id;
        }
        await person.DeleteAsync($"{TAGS}/{first}");

        (await person.PostAsJsonAsync(TAGS, new { name = "One more", description = "", colour = "#5562d6" })).StatusCode.ShouldBe(HttpStatusCode.Created);
    }

    [Test]
    public async Task Delete_ShouldKeepTheRowsAndTakeTheTagOffEveryRecording()
    {
        using var person = await NewPersonAsync();
        var tag = await TagKit.AddAsync(person, "Hiring");
        var keep = await TagKit.AddAsync(person, "Budget");
        var first = await UploadAsync(person);
        var second = await UploadAsync(person);
        foreach (var recording in new[] { first, second })
        {
            await TagKit.PutOnAsync(person, recording, tag);
            await TagKit.PutOnAsync(person, recording, keep);
        }

        (await person.DeleteAsync($"{TAGS}/{tag}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await person.GetFromJsonAsync<TagsPageView>(TAGS))!.Rows.Select(r => r.Id).ShouldBe([keep]);
        (await TagsOnAsync(first)).Select(t => t.Id).ShouldBe([keep]);
        (await TagsOnAsync(second)).Select(t => t.Id).ShouldBe([keep]);
        (await RowsAsync(first)).Count(r => r.TagId == tag).ShouldBe(1);
        (await RowsAsync(second)).Count(r => r.TagId == tag).ShouldBe(1);
    }

    [Test]
    public async Task Delete_WhenAlreadyDeleted_ShouldBe404()
    {
        using var person = await NewPersonAsync();
        var id = await TagKit.AddAsync(person, "Hiring");
        await person.DeleteAsync($"{TAGS}/{id}");

        (await person.DeleteAsync($"{TAGS}/{id}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task AnotherPersonsTag_ShouldBe404OnEveryRoute()
    {
        using var owner = await NewPersonAsync();
        using var stranger = await NewPersonAsync();
        var tag = await TagKit.AddAsync(owner, "Hiring");
        var recording = await UploadAsync(stranger);
        var body = new { name = "Mine now", description = "", colour = "#5562d6" };

        var responses = new[]
        {
            await stranger.PutAsJsonAsync($"{TAGS}/{tag}", body),
            await stranger.DeleteAsync($"{TAGS}/{tag}"),
            await stranger.PutAsync($"/api/recordings/{recording}/tags/{tag}", null),
            await stranger.DeleteAsync($"/api/recordings/{recording}/tags/{tag}"),
        };

        foreach (var response in responses)
        {
            response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
            ((string)(await BodyAsync(response))["error"]!).ShouldBe("That tag isn't on your list.");
        }
        (await owner.GetFromJsonAsync<TagsPageView>(TAGS))!.Rows.Single().Name.ShouldBe("Hiring");
        (await stranger.GetFromJsonAsync<TagsPageView>(TAGS))!.Rows.ShouldBeEmpty();
    }

    [Test]
    public async Task Routes_WhenSignedOut_ShouldBe401()
    {
        (await AnonymousClient.GetAsync(TAGS)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Recordings_ShouldLeaveOutDeletedRecordings()
    {
        using var person = await NewPersonAsync();
        var tag = await TagKit.AddAsync(person, "Hiring");
        var kept = await UploadAsync(person);
        var removed = await UploadAsync(person);
        await TagKit.PutOnAsync(person, kept, tag);
        await TagKit.PutOnAsync(person, removed, tag);
        (await person.GetFromJsonAsync<TagsPageView>(TAGS))!.Rows.Single().Recordings.ShouldBe(2);

        (await person.DeleteAsync($"/api/recordings/{removed}")).EnsureSuccessStatusCode();

        (await person.GetFromJsonAsync<TagsPageView>(TAGS))!.Rows.Single().Recordings.ShouldBe(1);
    }
}
