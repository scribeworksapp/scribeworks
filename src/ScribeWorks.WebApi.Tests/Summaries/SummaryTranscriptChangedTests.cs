using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Recordings.Sharing.Contracts;
using ScribeWorks.WebApi.Tests.Corrections;
using ScribeWorks.WebApi.Tests.Summaries.Api;

namespace ScribeWorks.WebApi.Tests.Summaries;

// D4, W9: the summary card says the transcript changed when the owner corrected it after the summary was made. Corrections are seeded.
[TestFixture]
public class SummaryTranscriptChangedTests : SummaryApiFixture
{
    private async Task<Guid> CorrectedAsync(string key, CorrectionKind kind = CorrectionKind.Misheard, bool join = true, params SpecVersion[] versions)
    {
        var id = await ReadyAsync(key, versions);
        if (join)
        {
            await CorrectionsSeed.JoinAsync(Factory.Services, ADMIN_EMAIL);
        }

        var row = new TranscriptCorrection { SegmentIndex = 0, StartMs = 0, EndMs = 4200, RawBefore = "word", RawAfter = "ward", Kind = kind, At = Clock.GetUtcNow().AddSeconds(30) };
        await CorrectionsSeed.AddAsync(Factory.Services, id, row, "ward word");
        return id;
    }

    private static async Task<bool> ChangedAsync(HttpClient client, Guid id)
        => (await BodyOf(await client.GetAsync($"/api/recordings/{id}")))["summary"]!["transcriptChanged"]!.GetValue<bool>();

    [TearDown]
    public async Task LeaveCleanAsync()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        foreach (var user in await db.Users.Where(u => u.ImproveTranscriptionSince != null).ToListAsync())
        {
            user.ImproveTranscriptionSince = null;
        }

        (await db.ServerSettings.SingleAsync(s => s.Id == ServerSettings.ROW_ID)).ImproveTranscriptionEnabled = true;
        await db.SaveChangesAsync();
    }

    [Test]
    public async Task SummaryCard_WhenCorrectedAfterSummary_ShouldSayTranscriptChanged()
    {
        var id = await CorrectedAsync("tc-after");

        (await ChangedAsync(Client, id)).ShouldBeTrue();
    }

    [Test]
    public async Task SummaryCard_WhenOnlyRestoredAfterSummary_ShouldNotSayChanged()
    {
        var id = await CorrectedAsync("tc-restored", CorrectionKind.Restored);

        (await ChangedAsync(Client, id)).ShouldBeFalse();
    }

    [Test]
    public async Task SummaryCard_AfterRegenerate_ShouldClearTranscriptChanged()
    {
        var id = await CorrectedAsync("tc-regen", CorrectionKind.Misheard, true, new SpecVersion(MARKDOWN), new SpecVersion(MARKDOWN));

        (await ChangedAsync(Client, id)).ShouldBeFalse();
    }

    [Test]
    public async Task SummaryCard_WhenNoCorrections_ShouldNotSayChanged()
    {
        var id = await ReadyAsync("tc-none");
        await CorrectionsSeed.JoinAsync(Factory.Services, ADMIN_EMAIL);

        (await ChangedAsync(Client, id)).ShouldBeFalse();
    }

    [Test]
    public async Task SummaryCard_WhenViewerIsSharedWith_ShouldNotSayChanged()
    {
        var id = await CorrectedAsync("tc-viewer");
        var email = "tc-viewer@example.test";
        await TestUsers.ApprovedAsync(email);
        using var viewer = ClientFor(email);
        var found = await Client.GetFromJsonAsync<PeopleSearchView>($"/api/people?q={Uri.EscapeDataString(email)}");
        (await Client.PostAsJsonAsync($"/api/recordings/{id}/sharing/people", new AddSharePeopleRequest([found!.People.Single(p => p.Email == email).UserId]))).EnsureSuccessStatusCode();
        await CorrectionsSeed.JoinAsync(Factory.Services, email);

        (await ChangedAsync(viewer, id)).ShouldBeFalse();
    }

    [Test]
    public async Task SummaryCard_WhenServerSwitchOff_ShouldNotSayChanged()
    {
        var id = await CorrectedAsync("tc-switch");
        using (var scope = Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            (await db.ServerSettings.SingleAsync(s => s.Id == ServerSettings.ROW_ID)).ImproveTranscriptionEnabled = false;
            await db.SaveChangesAsync();
        }

        (await ChangedAsync(Client, id)).ShouldBeFalse();
    }

    [Test]
    public async Task SummaryCard_WhenOwnerLeft_ShouldNotSayChanged()
    {
        var id = await CorrectedAsync("tc-left");
        using (var scope = Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            (await db.Users.SingleAsync(u => u.Email == ADMIN_EMAIL)).ImproveTranscriptionSince = null;
            await db.SaveChangesAsync();
        }

        (await ChangedAsync(Client, id)).ShouldBeFalse();
    }

    [Test]
    public async Task SummaryCard_WhenCutBySplitAfterSummary_ShouldStillSayChanged()
    {
        var id = await ReadyAsync("tc-cut");
        await CorrectionsSeed.JoinAsync(Factory.Services, ADMIN_EMAIL);
        var row = new TranscriptCorrection { SegmentIndex = 0, StartMs = 0, EndMs = 4200, RawBefore = "word", RawAfter = "ward", At = Clock.GetUtcNow().AddSeconds(30), State = CorrectionState.Cut };
        await CorrectionsSeed.AddAsync(Factory.Services, id, row, "ward word");

        (await ChangedAsync(Client, id)).ShouldBeTrue();
    }

    [Test]
    public async Task SummaryCard_WhenDetachedAfterSummary_ShouldNotSayChanged()
    {
        var id = await ReadyAsync("tc-detached");
        await CorrectionsSeed.JoinAsync(Factory.Services, ADMIN_EMAIL);
        var row = new TranscriptCorrection { SegmentIndex = 0, StartMs = 0, EndMs = 4200, RawBefore = "word", RawAfter = "ward", At = Clock.GetUtcNow().AddSeconds(30), State = CorrectionState.Detached };
        await CorrectionsSeed.AddAsync(Factory.Services, id, row, "ward word");

        (await ChangedAsync(Client, id)).ShouldBeFalse();
    }

    [Test]
    public async Task SummaryCard_WhenCorrectedAndUndoneAfterSummary_ShouldNotSayChanged()
    {
        var id = await ReadyAsync("tc-both-after");
        await CorrectionsSeed.JoinAsync(Factory.Services, ADMIN_EMAIL);
        var made = await UndoPairAsync(id, Clock.GetUtcNow().AddSeconds(30), Clock.GetUtcNow().AddSeconds(40));

        made.ShouldNotBe(Guid.Empty);
        (await ChangedAsync(Client, id)).ShouldBeFalse();
    }

    [Test]
    public async Task SummaryCard_WhenUndoingACorrectionMadeBeforeSummary_ShouldSayChanged()
    {
        var id = await ReadyAsync("tc-undo-before");
        await CorrectionsSeed.JoinAsync(Factory.Services, ADMIN_EMAIL);
        await UndoPairAsync(id, Clock.GetUtcNow().AddSeconds(-60), Clock.GetUtcNow().AddSeconds(40));

        (await ChangedAsync(Client, id)).ShouldBeTrue();
    }

    // A correction at one time that was undone, and the undo row at another. Returns the corrected row's id.
    private async Task<Guid> UndoPairAsync(Guid id, DateTimeOffset madeAt, DateTimeOffset undoneAt)
    {
        var made = await CorrectionsSeed.AddAsync(Factory.Services, id, new TranscriptCorrection { SegmentIndex = 0, StartMs = 0, EndMs = 4200, RawBefore = "word", RawAfter = "ward", At = madeAt, State = CorrectionState.Undone }, "ward word");
        await CorrectionsSeed.AddAsync(Factory.Services, id, new TranscriptCorrection { SegmentIndex = 0, StartMs = 0, EndMs = 4200, RawBefore = "ward", RawAfter = "word", Kind = CorrectionKind.Undo, UndoesId = made.Id, At = undoneAt }, "word word");
        return made.Id;
    }
}
