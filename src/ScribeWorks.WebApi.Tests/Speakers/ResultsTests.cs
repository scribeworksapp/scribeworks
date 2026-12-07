using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Speakers;
using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Speakers;

[TestFixture]
public class ResultsTests : SpeakersFixture
{
    // Six lines of 10 s each: 0-10 s, 10-20 s, and so on.
    private async Task<Guid> SixLinesAsync(string externalId)
    {
        var lines = Enumerable.Range(0, 6).Select(i => new SegmentInput(i * 10_000, (i + 1) * 10_000, $"Line {i}.")).ToList();
        return await CreateAsync(Client, NewRequest(externalId) with { DurationMs = 60_000, Segments = lines });
    }

    private async Task ApplyAsync(Guid id, bool keepFixes, params SpeakerTurn[] turns)
    {
        using var scope = Factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<ISpeakerResults>().ApplyAsync(id, turns, keepFixes);
    }

    [Test]
    public async Task Apply_WhenSegmentClustersAreGiven_ShouldUseThemInsteadOfTheOverlap()
    {
        var id = await SixLinesAsync("results-given");
        using (var scope = Factory.Services.CreateScope())
        {
            // The turns say lines 0-2 are cluster 7, but the given clusters win. Numbers follow the turns' first appearance.
            await scope.ServiceProvider.GetRequiredService<ISpeakerResults>().ApplyAsync(
                id, [new SpeakerTurn(0, 30_000, 7), new SpeakerTurn(30_000, 60_000, 2)], false, [2, 2, null, 7, 7, 2]);
        }

        var read = await ReadSpeakersAsync(id);
        read.Segments.Select(s => s.MachineNumber).ShouldBe([2, 2, null, 1, 1, 2]);
        read.Speakers.Select(s => s.Number).ShouldBe([1, 2]);
    }

    [Test]
    public async Task Apply_FirstRun_ShouldNumberSpeakersByFirstAppearance()
    {
        var id = await SixLinesAsync("results-first");

        await ApplyAsync(id, false, new SpeakerTurn(0, 20_000, 7), new SpeakerTurn(20_000, 40_000, 2), new SpeakerTurn(40_000, 60_000, 7));

        var read = await ReadSpeakersAsync(id);
        read.Speakers.Select(s => s.Number).ShouldBe([1, 2]);
        read.Segments.Select(s => s.MachineNumber).ShouldBe([1, 1, 2, 2, 1, 1]);
        read.Speakers.ShouldAllBe(s => s.Name == null && s.RemovedAt == null);
    }

    [Test]
    public async Task Apply_KeepFixes_ShouldKeepNamesOnTheSpeakersThatMatch()
    {
        var id = await SixLinesAsync("results-names");
        await SeedSpeakersAsync(id, (1, "Anna", [0, 1, 2]), (2, "Ben", [3, 4, 5]));
        await SetHandSpeakerAsync(id, 5, 1);

        // The engine now labels the voices the other way round and shifts the boundary a little.
        await ApplyAsync(id, true, new SpeakerTurn(0, 25_000, 9), new SpeakerTurn(25_000, 60_000, 4));

        var read = await ReadSpeakersAsync(id);
        read.Speakers.Select(s => (s.Number, s.Name, Removed: s.RemovedAt != null)).ShouldBe([(1, "Anna", false), (2, "Ben", false)]);
        read.Segments.Select(s => s.MachineNumber).ShouldBe([1, 1, 1, 2, 2, 2]);
        read.Segments[5].HandNumber.ShouldBe(1);
    }

    [Test]
    public async Task Apply_KeepFixes_ShouldKeepMerges()
    {
        var id = await SixLinesAsync("results-merge");
        await SeedSpeakersAsync(id, (1, null, [0, 1]), (2, null, [2, 3]), (3, null, [4, 5]));
        await SetMergedAsync(id, 3, 1);

        await ApplyAsync(id, true, new SpeakerTurn(0, 20_000, 5), new SpeakerTurn(20_000, 40_000, 6), new SpeakerTurn(40_000, 60_000, 8));

        var read = await ReadSpeakersAsync(id);
        read.Speakers.Count.ShouldBe(3);
        read.Speakers.Single(s => s.Number == 3).MergedIntoId.ShouldBe(read.Speakers.Single(s => s.Number == 1).Id);
        read.Segments.Select(s => s.MachineNumber).ShouldBe([1, 1, 2, 2, 3, 3]);
        read.Segments.Select(s => s.EffectiveNumber).ShouldBe([1, 1, 2, 2, 1, 1]);
    }

    [Test]
    public async Task Apply_StartOver_ShouldRemoveOldSpeakersAndClearHandMoves()
    {
        var id = await SixLinesAsync("results-over");
        await SeedSpeakersAsync(id, (1, "Anna", [0, 1, 2]), (2, null, [3, 4, 5]));
        await SetHandSpeakerAsync(id, 4, 1);

        await ApplyAsync(id, false, new SpeakerTurn(0, 30_000, 0), new SpeakerTurn(30_000, 60_000, 1));

        var read = await ReadSpeakersAsync(id);
        read.Speakers.Where(s => s.Number <= 2).ShouldAllBe(s => s.RemovedAt != null);
        read.Speakers.Where(s => s.Number > 2).Select(s => s.Number).ShouldBe([3, 4]);
        read.Speakers.Where(s => s.Number > 2).ShouldAllBe(s => s.Name == null && s.RemovedAt == null);
        read.Segments.ShouldAllBe(s => s.HandNumber == null);
        read.Segments.Select(s => s.MachineNumber).ShouldBe([3, 3, 3, 4, 4, 4]);
    }

    [Test]
    public async Task Apply_WhenNoTurns_ShouldLeaveEverySegmentWithoutASpeaker()
    {
        var id = await SixLinesAsync("results-none");
        await SeedSpeakersAsync(id, (1, null, [0, 1, 2, 3, 4, 5]));

        await ApplyAsync(id, false);

        var read = await ReadSpeakersAsync(id);
        read.Segments.ShouldAllBe(s => s.MachineNumber == null && s.EffectiveNumber == null);
    }

    [Test]
    public async Task Apply_WhenASplitRowExists_ShouldLabelItFromItsOwnTimes()
    {
        // The last row has the highest index but starts in the middle, as a split line does.
        var lines = new List<SegmentInput>
        {
            new(0, 10_000, "First half of a split line"),
            new(20_000, 30_000, "Last."),
            new(10_000, 20_000, "second half."),
        };
        var id = await CreateAsync(Client, NewRequest("results-split") with { DurationMs = 30_000, Segments = lines });

        await ApplyAsync(id, false, new SpeakerTurn(0, 10_000, 0), new SpeakerTurn(10_000, 20_000, 1), new SpeakerTurn(20_000, 30_000, 0));

        var read = await ReadSpeakersAsync(id);
        read.Segments.Select(s => s.MachineNumber).ShouldBe([1, 1, 2]);
    }
}
