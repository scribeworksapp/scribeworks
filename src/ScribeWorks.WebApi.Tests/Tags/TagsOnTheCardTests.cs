using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Tests.Summaries;

namespace ScribeWorks.WebApi.Tests.Tags;

// C3: the summary card carries the owner's tags in every state, and nothing for anyone else (Q3).
[TestFixture]
public class TagsOnTheCardTests : TagsFixture
{
    private SummarySeed Seed => new(Factory.Services, Clock);

    private static string CardUrl(Guid id) => $"/api/recordings/{id}/summary";

    private static async Task<JsonNode> CardAsync(HttpClient person, Guid id) => (await JsonOf(await person.GetAsync(CardUrl(id))))!;

    private async Task<Guid> ReadyAsync(HttpClient person, params SpecVersion[] versions)
    {
        var id = await UploadAsync(person);
        await Seed.SummaryAsync(id, new SummarySpec { TemplateId = Guid.NewGuid(), TemplateName = "Meeting", TemplateVersion = 1, Versions = versions.Length > 0 ? versions : [new SpecVersion("## Overview\nShip it.\n")] });
        return id;
    }

    [Test]
    public async Task Owner_ShouldGetTagsInEveryState()
    {
        using var person = await NewPersonAsync();
        var zeta = await TagKit.AddAsync(person, "Zeta");
        var alpha = await TagKit.AddAsync(person, "alpha");
        var states = new Dictionary<string, Guid>
        {
            ["none"] = await UploadAsync(person),
            ["ready"] = await ReadyAsync(person),
        };
        foreach (var (state, spec) in new Dictionary<string, SummarySpec>
        {
            ["failed"] = new() { State = SummaryState.Failed, Error = "The model said no.", Versions = [new SpecVersion("## Overview\nOld.\n")] },
            ["queued"] = new() { State = SummaryState.Queued, Position = 1 },
        })
        {
            var id = await UploadAsync(person);
            await Seed.SummaryAsync(id, spec);
            states[state] = id;
        }

        foreach (var (state, id) in states)
        {
            await TagKit.PutOnAsync(person, id, zeta);
            await TagKit.PutOnAsync(person, id, alpha);
            var tags = (await CardAsync(person, id))["tags"]!.AsArray();
            tags.Select(t => t!["name"]!.GetValue<string>()).ShouldBe(["alpha", "Zeta"], $"state {state}");
            tags[0]!["colour"]!.GetValue<string>().ShouldBe("#5562d6");
        }
    }

    [Test]
    public async Task Owner_WithNoTags_ShouldGetAnEmptyList()
    {
        using var person = await NewPersonAsync();
        var id = await ReadyAsync(person);

        (await CardAsync(person, id))["tags"]!.AsArray().ShouldBeEmpty();
        (await CardAsync(person, await UploadAsync(person)))["tags"]!.AsArray().ShouldBeEmpty();
    }

    [Test]
    public async Task Viewer_ShouldGetNull()
    {
        using var owner = await NewPersonAsync();
        using var shared = await NewPersonAsync();
        using var link = await NewPersonAsync();
        var id = await ReadyAsync(owner);
        var tag = await TagKit.AddAsync(owner, "Hiring");
        await TagKit.PutOnAsync(owner, id, tag);
        (await ShareAsync(owner, id, await IdOfAsync(shared))).EnsureSuccessStatusCode();
        (await SetLinkScopeAsync(owner, id, "server")).EnsureSuccessStatusCode();

        (await CardAsync(owner, id))["tags"]!.AsArray().Count.ShouldBe(1);
        var viaPerson = (await JsonOf(await shared.GetAsync($"/api/recordings/{id}")))!["summary"]!;
        var viaLink = (await JsonOf(await link.GetAsync($"/api/recordings/{id}")))!["summary"]!;
        viaPerson.AsObject().ContainsKey("tags").ShouldBeTrue();
        viaPerson["tags"].ShouldBeNull();
        viaLink.AsObject().ContainsKey("tags").ShouldBeTrue();
        viaLink["tags"].ShouldBeNull();
    }

    [Test]
    public async Task Owner_WhenATagIsDeleted_ShouldNotGetIt()
    {
        using var person = await NewPersonAsync();
        var id = await ReadyAsync(person);
        var tag = await TagKit.AddAsync(person, "Hiring");
        await TagKit.PutOnAsync(person, id, tag);
        (await person.DeleteAsync($"/api/tags/{tag}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await CardAsync(person, id))["tags"]!.AsArray().ShouldBeEmpty();
    }

    [Test]
    public async Task OlderVersionRestored_ShouldKeepTheTags()
    {
        using var person = await NewPersonAsync();
        var id = await ReadyAsync(person, new SpecVersion("## Overview\nFirst.\n"), new SpecVersion("## Overview\nSecond.\n", SummaryVersionKind.Edited));
        var tag = await TagKit.AddAsync(person, "Hiring");
        await TagKit.PutOnAsync(person, id, tag);

        var response = await person.PostAsync($"{CardUrl(id)}/versions/1/restore", null);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await JsonOf(response))!["overview"]!.GetValue<string>().ShouldBe("First.");
        (await CardAsync(person, id))["tags"]!.AsArray().Single()!["id"]!.GetValue<Guid>().ShouldBe(tag);
        (await TagsOnAsync(id)).Select(t => t.Id).ShouldBe([tag]);
    }
}
