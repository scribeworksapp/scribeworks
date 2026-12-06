using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Tests.Speakers;

// Move lines to another speaker (K3).
[TestFixture]
public class MoveTests : SpeakersFixture
{
    [Test]
    public async Task Move_ShouldSetHandSpeakerOnEachIndexAndLeaveTheMachineLabel()
    {
        var id = await CreateWithTwoSpeakersAsync("move-hand");
        var two = (await ReadSpeakersAsync(id)).Speakers.Single(s => s.Number == 2).Id;

        var response = await MoveAsync(Client, id, new { indexes = new[] { 0, 1 }, toSpeakerId = two });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var read = await ReadSpeakersAsync(id);
        read.Segments.Take(2).ShouldAllBe(s => s.HandNumber == 2 && s.MachineNumber == 1 && s.EffectiveNumber == 2);
        read.Segments[2].HandNumber.ShouldBeNull();
        read.Segments[2].EffectiveNumber.ShouldBe(2);
        read.Speakers.Count.ShouldBe(2);
    }

    [Test]
    public async Task Move_ToNull_ShouldCreateTheNextNumberedSpeaker()
    {
        var id = await CreateWithTwoSpeakersAsync("move-new");
        await SetRemovedAsync(id, 2);

        var response = await MoveAsync(Client, id, new { indexes = new[] { 1 }, toSpeakerId = (Guid?)null });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var read = await ReadSpeakersAsync(id);
        read.Speakers.Select(s => s.Number).ShouldBe([1, 2, 3]);
        read.Speakers.Single(s => s.Number == 3).Name.ShouldBeNull();
        read.Segments[1].HandNumber.ShouldBe(3);
        read.Segments[0].HandNumber.ShouldBeNull();
        read.Segments[2].HandNumber.ShouldBeNull();
    }

    [Test]
    public async Task Move_WhenAnIndexOrSpeakerIsUnknownMergedOrRemoved_ShouldBe400AndChangeNothing()
    {
        var id = await CreateWithTwoSpeakersAsync("move-bad");
        await Client.PostAsJsonAsync($"/api/recordings/{id}/segments/move", new { indexes = new[] { 0 }, toSpeakerId = (Guid?)null });
        await SeedExtraSpeakersAsync(id);
        var before = await ReadSpeakersAsync(id);
        var live = before.Speakers.Single(s => s.Number == 2).Id;
        var merged = before.Speakers.Single(s => s.Number == 4).Id;
        var removed = before.Speakers.Single(s => s.Number == 5).Id;

        var bodies = new object?[]
        {
            new { indexes = new[] { 0, 99 }, toSpeakerId = live },
            new { indexes = new[] { 0 }, toSpeakerId = Guid.NewGuid() },
            new { indexes = new[] { 0 }, toSpeakerId = merged },
            new { indexes = new[] { 0 }, toSpeakerId = removed },
            new { indexes = Array.Empty<int>(), toSpeakerId = live },
            new { toSpeakerId = live },
        };
        foreach (var body in bodies)
        {
            var response = await MoveAsync(Client, id, body);

            response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
            (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("invalid_request");
        }

        var after = await ReadSpeakersAsync(id);
        after.Speakers.Count.ShouldBe(before.Speakers.Count);
        after.Segments.ShouldBe(before.Segments);
    }

    [Test]
    public async Task Move_WhenSpeakerIsInAnotherRecording_ShouldBe400()
    {
        var id = await CreateWithTwoSpeakersAsync("move-other-a");
        var other = await CreateWithTwoSpeakersAsync("move-other-b");
        var foreign = (await ReadSpeakersAsync(other)).Speakers[0].Id;

        var response = await MoveAsync(Client, id, new { indexes = new[] { 0 }, toSpeakerId = foreign });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ReadSpeakersAsync(id)).Segments.ShouldAllBe(s => s.HandNumber == null);
    }

    [Test]
    public async Task Move_WhenNotYours_ShouldBe404()
    {
        var id = await CreateWithTwoSpeakersAsync("move-not-yours");
        using var other = ClientFor(await TestUsers.ApprovedAsync("move-other@example.test"));

        var response = await MoveAsync(other, id, new { indexes = new[] { 0 }, toSpeakerId = (Guid?)null });

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await ReadSpeakersAsync(id)).Speakers.Count.ShouldBe(2);
    }

    [TestCase(SpeakersState.Queued)]
    [TestCase(SpeakersState.Running)]
    public async Task Move_WhenBusy_ShouldBe409(SpeakersState state)
    {
        var id = await CreateWithTwoSpeakersAsync($"move-busy-{state}");
        await SetStateAsync(id, state, 10);

        var response = await MoveAsync(Client, id, new { indexes = new[] { 0 }, toSpeakerId = (Guid?)null });

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("speakers_busy");
        (await ReadSpeakersAsync(id)).Speakers.Count.ShouldBe(2);
    }

    private static Task<HttpResponseMessage> MoveAsync(HttpClient client, Guid id, object? body)
        => client.PostAsJsonAsync($"/api/recordings/{id}/segments/move", body);

    // Line 0 and 1 are speaker 1's, line 2 is speaker 2's.
    private async Task<Guid> CreateWithTwoSpeakersAsync(string externalId)
    {
        var id = await CreateAsync(Client, NewRequest(externalId));
        await SeedSpeakersAsync(id, (1, "Mara", [0, 1]), (2, null, [2]));
        return id;
    }

    // Speakers 3 to 5: 4 is merged into 1, 5 is removed.
    private async Task SeedExtraSpeakersAsync(Guid id)
    {
        await SeedSpeakersAsync(id, (4, null, []), (5, null, []));
        await SetMergedAsync(id, 4, 1);
        await SetRemovedAsync(id, 5);
    }
}
