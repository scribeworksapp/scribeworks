using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Tests.Speakers;

[TestFixture]
public class NameTests : SpeakersApiFixture
{
    private async Task<(Guid Id, Guid Speaker1, Guid Speaker2)> DoneAsync(string externalId, HttpClient? client = null)
    {
        var id = await CreateAsync(client ?? Client, NewRequest(externalId));
        await SeedSpeakersAsync(id, (1, null, [0, 2]), (2, "Mara", [1]));
        var read = await ReadSpeakersAsync(id);
        return (id, read.Speakers.Single(s => s.Number == 1).Id, read.Speakers.Single(s => s.Number == 2).Id);
    }

    private static Task<HttpResponseMessage> RenameAsync(HttpClient client, Guid id, Guid speakerId, string? name)
        => client.PatchAsJsonAsync($"/api/recordings/{id}/speakers/{speakerId}", new { name });

    [Test]
    public async Task Rename_ShouldSetAndTrimTheName()
    {
        var (id, one, _) = await DoneAsync("name-set");

        var response = await RenameAsync(Client, id, one, "  Lena Fischer  ");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await ReadSpeakersAsync(id)).Speakers.Single(s => s.Number == 1).Name.ShouldBe("Lena Fischer");
    }

    [Test]
    public async Task Rename_WhenNameIsNull_ShouldClearIt()
    {
        var (id, _, two) = await DoneAsync("name-clear");

        (await RenameAsync(Client, id, two, null)).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await ReadSpeakersAsync(id)).Speakers.Single(s => s.Number == 2).Name.ShouldBeNull();
    }

    [TestCase("")]
    [TestCase("   ")]
    [TestCase("\t\n")]
    public async Task Rename_WhenBlank_ShouldBe400InvalidRequestAndKeepTheName(string name)
    {
        var (id, _, two) = await DoneAsync($"name-blank-{name.Length}-{(int)name.FirstOrDefault()}");

        await AssertInvalidAsync(await RenameAsync(Client, id, two, name));

        (await ReadSpeakersAsync(id)).Speakers.Single(s => s.Number == 2).Name.ShouldBe("Mara");
    }

    [Test]
    public async Task Rename_WhenOver100Chars_ShouldBe400InvalidRequest()
    {
        var (id, one, _) = await DoneAsync("name-long");

        await AssertInvalidAsync(await RenameAsync(Client, id, one, new string('a', 101)));
        (await RenameAsync(Client, id, one, new string('a', 100))).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    private static async Task AssertInvalidAsync(HttpResponseMessage response)
    {
        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("invalid_request");
    }

    [Test]
    public async Task Rename_WhenSpeakerIsMergedRemovedOrFromAnotherRecording_ShouldBe404()
    {
        var (id, one, two) = await DoneAsync("name-gone");
        var (_, otherSpeaker, _) = await DoneAsync("name-gone-other");
        await SetMergedAsync(id, 1, 2);

        (await RenameAsync(Client, id, one, "Nope")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        await SetRemovedAsync(id, 2);
        (await RenameAsync(Client, id, two, "Nope")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await RenameAsync(Client, id, otherSpeaker, "Nope")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await RenameAsync(Client, id, Guid.NewGuid(), "Nope")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Rename_WhenNotYours_ShouldBe404()
    {
        var (id, one, _) = await DoneAsync("name-not-yours");
        using var other = ClientFor(await TestUsers.ApprovedAsync("name-other@example.test"));

        (await RenameAsync(other, id, one, "Nope")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await ReadSpeakersAsync(id)).Speakers.Single(s => s.Number == 1).Name.ShouldBeNull();
    }

    [TestCase(SpeakersState.Queued)]
    [TestCase(SpeakersState.Running)]
    public async Task Rename_WhenBusy_ShouldBe409(SpeakersState state)
    {
        var (id, one, _) = await DoneAsync($"name-busy-{state}");
        await SetStateAsync(id, state, 10);

        var response = await RenameAsync(Client, id, one, "Nope");

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("speakers_busy");
        (await ReadSpeakersAsync(id)).Speakers.Single(s => s.Number == 1).Name.ShouldBeNull();
    }
}
