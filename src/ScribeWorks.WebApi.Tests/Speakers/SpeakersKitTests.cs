using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Tests.Speakers;

// The kit's own tests: each arranger changes what ReadSpeakersAsync reads back, and nothing else.
[TestFixture]
public class SpeakersKitTests : SpeakersFixture
{
    private async Task<Guid> SeededAsync(string externalId)
    {
        var id = await CreateAsync(Client, NewRequest(externalId));
        await SeedSpeakersAsync(id, (1, "Mara Okafor", [0, 2]), (2, null, [1]));
        return id;
    }

    [Test]
    public async Task SeedSpeakers_ThenRead_ShouldRoundTrip()
    {
        var id = await CreateAsync(Client, NewRequest("kit-seed"));
        (await ReadSpeakersAsync(id)).State.ShouldBe(SpeakersState.None);

        await SeedSpeakersAsync(id, (1, "Mara Okafor", [0, 2]), (2, null, [1]));

        var read = await ReadSpeakersAsync(id);
        read.State.ShouldBe(SpeakersState.Done);
        read.Progress.ShouldBe(100);
        read.FoundAt.ShouldBe(Clock.GetUtcNow());
        read.Speakers.Select(s => (s.Number, s.Name)).ShouldBe([(1, "Mara Okafor"), (2, (string?)null)]);
        read.Segments.Select(s => (s.Index, s.MachineNumber, s.HandNumber, s.EffectiveNumber))
            .ShouldBe([(0, (int?)1, (int?)null, (int?)1), (1, 2, null, 2), (2, 1, null, 1)]);
        read.Segments[0].MachineSpeakerId.ShouldBe(read.Speakers[0].Id);
    }

    [Test]
    public async Task SetState_WhenGivenAProgressAndError_ShouldReadBack()
    {
        var id = await SeededAsync("kit-state");

        await SetStateAsync(id, SpeakersState.Failed, 40, "The audio could not be read.");

        var read = await ReadSpeakersAsync(id);
        read.State.ShouldBe(SpeakersState.Failed);
        read.Progress.ShouldBe(40);
        read.Error.ShouldBe("The audio could not be read.");
        read.Speakers.Count.ShouldBe(2);
    }

    [Test]
    public async Task SetHandSpeaker_WhenGivenALineAndANumber_ShouldMakeThatSpeakerEffective()
    {
        var id = await SeededAsync("kit-hand");

        await SetHandSpeakerAsync(id, 1, 1);

        var line = (await ReadSpeakersAsync(id)).Segments[1];
        line.MachineNumber.ShouldBe(2);
        line.HandNumber.ShouldBe(1);
        line.EffectiveNumber.ShouldBe(1);
    }

    [Test]
    public async Task SetMerged_WhenOneSpeakerGoesIntoAnother_ShouldResolveItsLinesToTheOther()
    {
        var id = await SeededAsync("kit-merged");

        await SetMergedAsync(id, 2, 1);

        var read = await ReadSpeakersAsync(id);
        read.Speakers[1].MergedIntoId.ShouldBe(read.Speakers[0].Id);
        read.Segments[1].MachineNumber.ShouldBe(2);
        read.Segments[1].EffectiveNumber.ShouldBe(1);
    }

    [Test]
    public async Task SetRemoved_WhenASpeakerIsRemoved_ShouldResolveItsLinesToNone()
    {
        var id = await SeededAsync("kit-removed");

        await SetRemovedAsync(id, 1);

        var read = await ReadSpeakersAsync(id);
        read.Speakers[0].RemovedAt.ShouldBe(Clock.GetUtcNow());
        read.Segments[0].EffectiveSpeakerId.ShouldBeNull();
        read.Segments[1].EffectiveNumber.ShouldBe(2);
    }
}
