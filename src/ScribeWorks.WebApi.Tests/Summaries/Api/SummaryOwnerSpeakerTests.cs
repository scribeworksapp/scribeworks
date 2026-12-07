namespace ScribeWorks.WebApi.Tests.Summaries.Api;

// D6: an action item's owner is a speaker when it equals the current label of one of the recording's speakers.
[TestFixture]
public class SummaryOwnerSpeakerTests : SummaryApiFixture
{
    private const string OWNERS = "## Overview\nA plan.\n## Action items\n- **Joel:** Send the notes. [00:10]\n- **Priya:** Book the room. [00:20]\n- **No owner said:** Check the budget. [00:30]\n";

    [Test]
    public async Task Card_WhenOwnerIsASpeakersLabel_ShouldCarryTheSpeakersId()
    {
        var id = await ReadyAsync("owner-match", new SpecVersion(OWNERS));
        var speakers = await SummarySpeakerSeed.AddAsync(Factory.Services, Clock, id, (1, "joel ", [0]), (2, null, []));

        var items = (await BodyOf(await Client.GetAsync(Url(id))))["sections"]![0]!["items"]!;

        items[0]!["ownerSpeakerId"]!.GetValue<Guid>().ShouldBe(speakers[1]);
        items[1]!["ownerSpeakerId"].ShouldBeNull();
        items[2]!["ownerSpeakerId"].ShouldBeNull();
    }

    [Test]
    public async Task Card_WhenOwnerHasNoLabelNamedSoYet_ShouldMatchSpeakerNumberLabel()
    {
        var id = await ReadyAsync("owner-number", new SpecVersion("## Overview\nA.\n## Action items\n- **Speaker 2:** Do it. [00:10]\n"));
        var speakers = await SummarySpeakerSeed.AddAsync(Factory.Services, Clock, id, (1, "Joel", [0]), (2, null, []));

        var items = (await BodyOf(await Client.GetAsync(Url(id))))["sections"]![0]!["items"]!;

        items[0]!["ownerSpeakerId"]!.GetValue<Guid>().ShouldBe(speakers[2]);
    }

    [Test]
    public async Task Card_WhenTheOwnersSpeakerWasMergedAway_ShouldResolveToTheMergeTarget()
    {
        var id = await ReadyAsync("owner-merge", new SpecVersion("## Overview\nA.\n## Action items\n- **Speaker 3:** Do it. [00:10]\n"));
        var speakers = await SummarySpeakerSeed.AddAsync(Factory.Services, Clock, id, (1, "Joel", [0]), (3, null, [1]));
        await SummarySpeakerSeed.MergeAsync(Factory.Services, speakers[3], speakers[1]);

        var items = (await BodyOf(await Client.GetAsync(Url(id))))["sections"]![0]!["items"]!;

        items[0]!["ownerSpeakerId"]!.GetValue<Guid>().ShouldBe(speakers[1]);
    }

    [Test]
    public async Task Card_WhenTheOwnersSpeakerWasRemoved_ShouldHaveNoSpeakerId()
    {
        var id = await ReadyAsync("owner-removed", new SpecVersion("## Overview\nA.\n## Action items\n- **Speaker 3:** Do it. [00:10]\n"));
        var speakers = await SummarySpeakerSeed.AddAsync(Factory.Services, Clock, id, (1, "Joel", [0]), (3, null, [1]));
        await SummarySpeakerSeed.RemoveAsync(Factory.Services, clockNow: Clock.GetUtcNow(), speakers[3]);

        var items = (await BodyOf(await Client.GetAsync(Url(id))))["sections"]![0]!["items"]!;

        items[0]!["ownerSpeakerId"].ShouldBeNull();
    }

    [Test]
    public async Task Card_WhenOwnerIsUnknown_ShouldHaveNoSpeakerId()
    {
        var id = await ReadyAsync("owner-unknown", new SpecVersion(OWNERS));
        await SummarySpeakerSeed.AddAsync(Factory.Services, Clock, id, (1, "Sam", [0]), (2, "Alex", [1]));

        var items = (await BodyOf(await Client.GetAsync(Url(id))))["sections"]![0]!["items"]!;

        items[0]!["ownerSpeakerId"].ShouldBeNull();
    }
}
