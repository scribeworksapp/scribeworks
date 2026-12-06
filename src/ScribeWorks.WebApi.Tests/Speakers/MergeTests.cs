using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Tests.Speakers;

[TestFixture]
public class MergeTests : SpeakersFixture
{
    // Recording with speakers 1 (lines 0, 1), 2 (line 2, named) and 3 (no lines).
    private async Task<Guid> SeededAsync(string externalId)
    {
        var id = await CreateAsync(Client, NewRequest(externalId));
        await SeedSpeakersAsync(id, (1, null, [0, 1]), (2, "Mara Okafor", [2]), (3, null, []));
        return id;
    }

    private async Task<Guid> IdOfAsync(Guid recordingId, int number) => (await ReadSpeakersAsync(recordingId)).Speakers.Single(s => s.Number == number).Id;

    private async Task<HttpResponseMessage> MergeAsync(HttpClient client, Guid recordingId, int fromNumber, Guid intoId)
        => await client.PostAsJsonAsync($"/api/recordings/{recordingId}/speakers/{await IdOfAsync(recordingId, fromNumber)}/merge", new { intoSpeakerId = intoId });

    private async Task<HttpResponseMessage> UnmergeAsync(HttpClient client, Guid recordingId, int number)
        => await client.PostAsync($"/api/recordings/{recordingId}/speakers/{await IdOfAsync(recordingId, number)}/unmerge", null);

    [Test]
    public async Task Merge_ShouldResolveEveryLineOfTheMergedSpeakerToTheTarget()
    {
        var id = await SeededAsync("merge-resolve");
        await SetHandSpeakerAsync(id, 2, 1);

        (await MergeAsync(Client, id, 1, await IdOfAsync(id, 2))).StatusCode.ShouldBe(HttpStatusCode.OK);

        var read = await ReadSpeakersAsync(id);
        read.Segments.Select(s => s.EffectiveNumber).ShouldBe([2, 2, 2]);
        read.Segments.Select(s => s.MachineNumber).ShouldBe([1, 1, 2]);
        read.Segments[2].HandNumber.ShouldBe(1);
        read.Speakers.Select(s => s.RemovedAt).ShouldAllBe(r => r == null);
        read.Speakers.Count.ShouldBe(3);
    }

    [Test]
    public async Task Merge_ShouldKeepTheTargetsName()
    {
        var id = await SeededAsync("merge-name");

        await MergeAsync(Client, id, 1, await IdOfAsync(id, 2));

        (await ReadSpeakersAsync(id)).Speakers.Select(s => s.Name).ShouldBe([null, "Mara Okafor", null]);
    }

    [Test]
    public async Task Unmerge_ShouldRestoreEveryLineExactly()
    {
        var id = await SeededAsync("merge-undo");
        await SetHandSpeakerAsync(id, 2, 1);
        var before = await ReadSpeakersAsync(id);
        await MergeAsync(Client, id, 1, await IdOfAsync(id, 2));

        (await UnmergeAsync(Client, id, 1)).StatusCode.ShouldBe(HttpStatusCode.OK);

        var after = await ReadSpeakersAsync(id);
        after.Segments.ShouldBe(before.Segments);
        after.Speakers.ShouldBe(before.Speakers);
    }

    [Test]
    public async Task Merge_Chain_ShouldResolveToTheLast()
    {
        var id = await SeededAsync("merge-chain");

        await MergeAsync(Client, id, 1, await IdOfAsync(id, 2));
        await MergeAsync(Client, id, 2, await IdOfAsync(id, 3));

        (await ReadSpeakersAsync(id)).Segments.Select(s => s.EffectiveNumber).ShouldBe([3, 3, 3]);
    }

    [Test]
    public async Task Merge_IntoItselfIntoAMergedOrRemovedSpeakerOrAcrossRecordings_ShouldBe400()
    {
        var id = await SeededAsync("merge-bad");
        var other = await SeededAsync("merge-bad-other");
        await SetMergedAsync(id, 3, 2);
        await SetRemovedAsync(id, 1);
        var otherSpeaker = await IdOfAsync(other, 1);

        var live = await IdOfAsync(id, 2);
        var cases = new (Guid From, Guid Into)[]
        {
            (live, live),                                  // itself
            (live, await IdOfAsync(id, 3)),                // into a merged speaker
            (live, await IdOfAsync(id, 1)),                // into a removed speaker
            (live, otherSpeaker),                          // into another recording's speaker
            (live, Guid.NewGuid()),                        // into nobody
            (await IdOfAsync(id, 1), live),                // a removed speaker
            (await IdOfAsync(id, 3), live),                // an already merged speaker
            (otherSpeaker, live),                          // another recording's speaker
        };

        foreach (var (from, into) in cases)
        {
            var response = await Client.PostAsJsonAsync($"/api/recordings/{id}/speakers/{from}/merge", new { intoSpeakerId = into });
            response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
            (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("invalid_request");
        }
    }

    [Test]
    public async Task Merge_WhenTheBodyHasNoTarget_ShouldBe400InvalidRequest()
    {
        var id = await SeededAsync("merge-no-target");

        var response = await Client.PostAsJsonAsync($"/api/recordings/{id}/speakers/{await IdOfAsync(id, 1)}/merge", new { });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("invalid_request");
    }

    [Test]
    public async Task Unmerge_WhenTheSpeakerWasRemoved_ShouldBeAllowed()
    {
        var id = await SeededAsync("unmerge-removed");
        await SetMergedAsync(id, 1, 2);
        await SetRemovedAsync(id, 1);

        (await UnmergeAsync(Client, id, 1)).StatusCode.ShouldBe(HttpStatusCode.OK);

        var speaker = (await ReadSpeakersAsync(id)).Speakers.Single(s => s.Number == 1);
        speaker.MergedIntoId.ShouldBeNull();
        speaker.RemovedAt.ShouldNotBeNull();
    }

    [Test]
    public async Task Merge_WhenItWouldMakeALoop_ShouldBe400()
    {
        var id = await SeededAsync("merge-loop");
        await SetMergedAsync(id, 1, 2);

        (await MergeAsync(Client, id, 2, await IdOfAsync(id, 1))).StatusCode.ShouldBe(HttpStatusCode.BadRequest);

        (await ReadSpeakersAsync(id)).Speakers.Single(s => s.Number == 2).MergedIntoId.ShouldBeNull();
    }

    [Test]
    public async Task Unmerge_WhenNotMerged_ShouldBe400()
    {
        var id = await SeededAsync("unmerge-not-merged");

        var response = await UnmergeAsync(Client, id, 1);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("invalid_request");
    }

    [Test]
    public async Task Merge_WhenNotYours_ShouldBe404()
    {
        var id = await SeededAsync("merge-not-yours");
        var from = await IdOfAsync(id, 1);
        var into = await IdOfAsync(id, 2);
        using var other = ClientFor(await TestUsers.ApprovedAsync("merge-other@example.test"));

        (await other.PostAsJsonAsync($"/api/recordings/{id}/speakers/{from}/merge", new { intoSpeakerId = into })).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await other.PostAsync($"/api/recordings/{id}/speakers/{from}/unmerge", null)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await ReadSpeakersAsync(id)).Speakers.ShouldAllBe(s => s.MergedIntoId == null);
    }

    [TestCase(SpeakersState.Queued)]
    [TestCase(SpeakersState.Running)]
    public async Task Merge_WhenBusy_ShouldBe409(SpeakersState state)
    {
        var id = await SeededAsync($"merge-busy-{state}");
        var into = await IdOfAsync(id, 2);
        await SetStateAsync(id, state, 10);

        var response = await MergeAsync(Client, id, 1, into);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("speakers_busy");
        (await ReadSpeakersAsync(id)).Speakers.ShouldAllBe(s => s.MergedIntoId == null);
    }
}
