using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Admin;

// The hourly sweep, run one round at a time. People are arranged through the kit and never make a request, so none is "seen".
[TestFixture]
public class SweepTests : AdminFixture
{
    [Test]
    public async Task Sweep_WhenUnseen13Months_ShouldDeleteProfileAndPartsAndWriteExpired()
    {
        var email = await UnseenAsync("unseen-13@example.test", months: 13);
        await Voice.SeedChunkAsync(email, (await Voice.ReadVoiceAsync(email)).Profile!.ConsentId, 1, PRINT, 8000);

        await Sweep.SweepOnceAsync(CancellationToken.None);

        var read = await Voice.ReadVoiceAsync(email);
        read.Profile.ShouldBeNull();
        read.Chunks.ShouldBeEmpty();
        read.Events.Count(e => e.Kind == VoiceEventKind.Expired).ShouldBe(1);
    }

    [Test]
    public async Task Sweep_WhenUnseen11Months_ShouldKeepIt()
    {
        var email = await UnseenAsync("unseen-11@example.test", months: 11);

        await Sweep.SweepOnceAsync(CancellationToken.None);

        var read = await Voice.ReadVoiceAsync(email);
        read.Profile.ShouldNotBeNull();
        read.Events.ShouldNotContain(e => e.Kind == VoiceEventKind.Expired);
    }

    [Test]
    public async Task Sweep_WhenSeenRecentlyButMadeLongAgo_ShouldKeepIt()
    {
        var email = await UnseenAsync("seen-recently@example.test", months: 20);
        await Voice.SetLastSeenAsync(email, Clock.GetUtcNow().AddDays(-3));

        await Sweep.SweepOnceAsync(CancellationToken.None);

        (await Voice.ReadVoiceAsync(email)).Profile.ShouldNotBeNull();
    }

    [Test]
    public async Task Sweep_WhenNeverSeenAndMadeRecently_ShouldKeepIt()
    {
        var email = await EnrolledAsync("never-seen@example.test", Clock.GetUtcNow().AddDays(-2));
        await Voice.SetLastSeenAsync(email, null);

        await Sweep.SweepOnceAsync(CancellationToken.None);

        (await Voice.ReadVoiceAsync(email)).Profile.ShouldNotBeNull();
    }

    [Test]
    public async Task Sweep_ShouldUseTheMonthsSetting()
    {
        var fourMonths = await UnseenAsync("months-4@example.test", months: 4);
        var twoMonths = await UnseenAsync("months-2@example.test", months: 2);
        await Voice.SetSwitchAsync(on: true, months: 3, policyUrl: POLICY_URL);

        await Sweep.SweepOnceAsync(CancellationToken.None);

        (await Voice.ReadVoiceAsync(fourMonths)).Profile.ShouldBeNull();
        (await Voice.ReadVoiceAsync(twoMonths)).Profile.ShouldNotBeNull();

        await Voice.SetSwitchAsync(on: true, months: 24, policyUrl: POLICY_URL);
        var thirteen = await UnseenAsync("months-24@example.test", months: 13);

        await Sweep.SweepOnceAsync(CancellationToken.None);

        (await Voice.ReadVoiceAsync(thirteen)).Profile.ShouldNotBeNull();
    }

    [Test]
    public async Task Sweep_ShouldDeletePartsOlderThan30Minutes()
    {
        var email = await TestUsers.ApprovedAsync("old-parts@example.test");
        var consent = await Voice.SeedEventAsync(email, VoiceEventKind.Consented, Clock.GetUtcNow());
        await Voice.SeedChunkAsync(email, consent, 1, PRINT, 8000, Clock.GetUtcNow().AddMinutes(-31));
        await Voice.SeedChunkAsync(email, consent, 2, PRINT, 8000, Clock.GetUtcNow().AddMinutes(-29));

        await Sweep.SweepOnceAsync(CancellationToken.None);

        var read = await Voice.ReadVoiceAsync(email);
        read.Chunks.Select(c => c.Step).ShouldBe([2]);
        read.Events.Select(e => e.Kind).ShouldBe([VoiceEventKind.Consented]);
    }

    [Test]
    public async Task Sweep_WhenPersonRejected_ShouldDeleteAndWriteRemovedWithAccount()
    {
        var email = await TestUsers.RejectedAsync("sweep-rejected@example.test");
        await Voice.SeedProfileAsync(email, PRINT, Features.Speakers.Engine.SpeakerModels.EMBEDDING_SHA);
        await Voice.SeedChunkAsync(email, (await Voice.ReadVoiceAsync(email)).Profile!.ConsentId, 1, PRINT, 8000);

        await Sweep.SweepOnceAsync(CancellationToken.None);
        await Sweep.SweepOnceAsync(CancellationToken.None);

        var read = await Voice.ReadVoiceAsync(email);
        read.Profile.ShouldBeNull();
        read.Chunks.ShouldBeEmpty();
        read.Events.Count(e => e.Kind == VoiceEventKind.RemovedWithAccount).ShouldBe(1);
    }

    [Test]
    public async Task Sweep_ShouldSendAccountChangedToEachAffectedPerson()
    {
        var expired = await UnseenAsync("told-expired@example.test", months: 14);
        var rejected = await TestUsers.RejectedAsync("told-rejected@example.test");
        await Voice.SeedProfileAsync(rejected, PRINT, Features.Speakers.Engine.SpeakerModels.EMBEDDING_SHA);
        var kept = await UnseenAsync("told-kept@example.test", months: 1);
        var ids = new[] { await IdOfAsync(expired), await IdOfAsync(rejected), await IdOfAsync(kept) };
        var before = ids.Select(AccountChangedCount).ToArray();

        await Sweep.SweepOnceAsync(CancellationToken.None);

        AccountChangedCount(ids[0]).ShouldBe(before[0] + 1);
        AccountChangedCount(ids[1]).ShouldBe(before[1] + 1);
        AccountChangedCount(ids[2]).ShouldBe(before[2]);
    }

    [Test]
    public async Task Sweep_TwoRoundsAtOnce_ShouldWriteOneEventPerDeletedProfile()
    {
        var emails = new List<string>();
        for (var i = 0; i < 8; i++)
        {
            emails.Add(await UnseenAsync($"two-rounds-{i}@example.test", months: 15));
        }

        await Task.WhenAll(Sweep.SweepOnceAsync(CancellationToken.None), Sweep.SweepOnceAsync(CancellationToken.None));

        foreach (var email in emails)
        {
            var read = await Voice.ReadVoiceAsync(email);
            read.Profile.ShouldBeNull(email);
            read.Events.Count(e => e.Kind == VoiceEventKind.Expired).ShouldBe(1, email);
        }
    }

    // A profile made, and its owner last seen, that many months ago.
    private async Task<string> UnseenAsync(string email, int months)
    {
        var then = Clock.GetUtcNow().AddMonths(-months);
        await EnrolledAsync(email, then);
        await Voice.SetLastSeenAsync(email, then);
        return email;
    }
}
