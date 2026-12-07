using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Summaries;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using QueueReason = ScribeWorks.WebApi.Features.Summaries.SummaryJobReason;

namespace ScribeWorks.WebApi.Tests.Summaries.Backfill;

[TestFixture]
public class BackfillTests : BackfillFixture
{
    private static readonly DateTimeOffset Day = new(2026, 11, 1, 9, 0, 0, TimeSpan.Zero);

    [Test]
    public async Task Start_WhenMember_Should403()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("backfill-member@example.test"));

        var response = await member.PostAsJsonAsync(BACKFILL, new { action = "start" });

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        Queue.Jobs.ShouldBeEmpty();
    }

    [Test]
    public async Task Start_ShouldEnqueueNewestFirst()
    {
        var oldest = await UploadAsync(Day.AddDays(-10));
        var newest = await UploadAsync(Day);
        var middle = await UploadAsync(Day.AddDays(-5));
        var summarised = await UploadAsync(Day.AddDays(-2));
        await Seed.SummaryAsync(summarised, new SummarySpec { Versions = [new SpecVersion("Done.")] });

        Queue.Clear();

        await PostAsync(Client, "start");

        var mine = Queue.Jobs.Where(j => new[] { oldest, middle, newest }.Contains(j.RecordingId)).Select(j => j.RecordingId).ToList();
        mine.ShouldBe([newest, middle, oldest]);
        Queue.Jobs.ShouldAllBe(j => j.Reason == QueueReason.Backfill && j.TemplateId == null);
        Queue.Jobs.Select(j => j.RecordingId).ShouldNotContain(summarised);
    }

    [Test]
    public async Task Start_WhenEndpointNotSet_Should409()
    {
        await Ai.ClearTasksAsync();

        var response = await Client.PostAsJsonAsync(BACKFILL, new { action = "start" });

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        Queue.Jobs.ShouldBeEmpty();
    }

    [Test]
    public async Task Start_WhenRecordingTooShort_ShouldLeaveItOut()
    {
        var tooShort = await UploadAsync(Day, words: 79);
        Queue.Clear();

        await PostAsync(Client, "start");

        Queue.Jobs.Select(j => j.RecordingId).ShouldNotContain(tooShort);
    }

    [Test]
    public async Task Start_WhenThaiOfRealisticLength_ShouldQueueItAndLeaveTinyOut()
    {
        var thai = await UploadTextAsync(Day, ThaiSamples.VoiceNote);
        var tiny = await UploadTextAsync(Day, ThaiSamples.Tiny);
        Queue.Clear();

        await PostAsync(Client, "start");

        Queue.Jobs.Select(j => j.RecordingId).ShouldContain(thai);
        Queue.Jobs.Select(j => j.RecordingId).ShouldNotContain(tiny);
    }

    [Test]
    public async Task Stop_ShouldCancelBackfill()
    {
        var before = Queue.Cancels;

        await PostAsync(Client, "stop");

        Queue.Cancels.ShouldBe(before + 1);
    }

    [Test]
    public async Task Stop_WhenMember_Should403()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("backfill-member-stop@example.test"));

        var response = await member.PostAsJsonAsync(BACKFILL, new { action = "stop" });

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        Queue.Cancels.ShouldBe(0);
    }

    [Test]
    public async Task Status_ShouldCountRecordingsWithoutSummary()
    {
        var before = (await PostAsync(Client, "stop")).WithoutSummary;
        var none = await UploadAsync(Day);
        var failed = await UploadAsync(Day);
        var has = await UploadAsync(Day);
        await UploadAsync(Day, words: 10);
        await Seed.SummaryAsync(failed, new SummarySpec { State = SummaryState.Failed, Error = "The model did not answer." });
        await Seed.SummaryAsync(has, new SummarySpec { Versions = [new SpecVersion("Done.")] });

        var status = await PostAsync(Client, "stop");

        status.WithoutSummary.ShouldBe(before + 2);
        status.Running.ShouldBeFalse();
        status.Done.ShouldBe(0);
        none.ShouldNotBe(Guid.Empty);
    }
}
