using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Features.Corrections.Data;

namespace ScribeWorks.WebApi.Tests.Corrections.Export;

// Which lines the export holds, read through the admin page (export.lines, export.summaryLabel). Corrections are arranged with
// CorrectionsSeed. The zip is read only for what the selection itself decides: the 409 and its own left-out reasons.
[TestFixture]
public class ExportSelectionTests : CorrectionsFixture
{
    [SetUp]
    public async Task Reset()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.TranscriptCorrections.RemoveRange(await db.TranscriptCorrections.ToListAsync());
        foreach (var user in await db.Users.Where(u => u.ImproveTranscriptionSince != null).ToListAsync())
        {
            user.ImproveTranscriptionSince = null;
        }

        await db.SaveChangesAsync();
    }

    private async Task<CorrectionsExportView?> ExportAsync(int days = 90)
        => (await Client.GetFromJsonAsync<CorrectionsPageView>($"/api/admin/corrections?days={days}"))!.Export;

    // let's -> let us on the recording's first line, as a person's misheard correction.
    private Task<TranscriptCorrection> CorrectAsync(Guid id, string line, DateTimeOffset? at = null, CorrectionState state = CorrectionState.Applied, CorrectionKind kind = CorrectionKind.Misheard, string? raw = null, Guid? undoes = null)
        => CorrectionsSeed.AddAsync(
            Factory.Services,
            id,
            new TranscriptCorrection { RawBefore = raw ?? "let's", RawAfter = "let us", CharStart = line.IndexOf("let's", StringComparison.Ordinal), Kind = kind, State = state, At = at ?? default, UndoesId = undoes },
            line.Replace("let's", "let us", StringComparison.Ordinal));

    private async Task UpdateAsync(Action<AppDbContext> change)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        change(db);
        await db.SaveChangesAsync();
    }

    [Test]
    public async Task Select_WhenJoinedPersonCorrected_ShouldCountTheLine()
    {
        var (_, id, line) = await JoinedWithRecordingAsync("export-select-joined");
        await CorrectAsync(id, line);

        var export = await ExportAsync();

        export.ShouldNotBeNull().Lines.ShouldBe(1);
        export.SummaryLabel.ShouldEndWith(" of audio · 1 person");
        export.SummaryLabel.ShouldStartWith("1 corrected line · ");
    }

    [Test]
    public async Task Select_WhenPersonLeft_ShouldCountNothing()
    {
        var (_, id, line) = await JoinedWithRecordingAsync("export-select-left");
        await CorrectAsync(id, line);
        await UpdateAsync(db => db.Users.Single(u => u.Email == "export-select-left@example.test").ImproveTranscriptionSince = null);

        (await ExportAsync()).ShouldNotBeNull().Lines.ShouldBe(0);
    }

    [Test]
    public async Task Select_WhenPersonJoinedAgain_ShouldCountEarlierCorrections()
    {
        var (_, id, line) = await JoinedWithRecordingAsync("export-select-again");
        await CorrectAsync(id, line);
        await UpdateAsync(db => db.Users.Single(u => u.Email == "export-select-again@example.test").ImproveTranscriptionSince = null);
        await CorrectionsSeed.JoinAsync(Factory.Services, "export-select-again@example.test");

        (await ExportAsync()).ShouldNotBeNull().Lines.ShouldBe(1);
    }

    [Test]
    public async Task Select_WhenRecordingHasNoAudio_ShouldCountNothing()
    {
        var (_, id, line) = await JoinedWithRecordingAsync("export-select-noaudio");
        await CorrectAsync(id, line);
        await UpdateAsync(db => db.Recordings.Single(r => r.Id == id).AudioBlobKey = null);

        (await ExportAsync()).ShouldNotBeNull().Lines.ShouldBe(0);
    }

    [Test]
    public async Task Select_WhenRecordingDeleted_ShouldCountNothing()
    {
        var (_, id, line) = await JoinedWithRecordingAsync("export-select-deleted");
        await CorrectAsync(id, line);
        await UpdateAsync(db => db.Recordings.Single(r => r.Id == id).DeletedAt = Clock.GetUtcNow());

        (await ExportAsync()).ShouldNotBeNull().Lines.ShouldBe(0);
    }

    [Test]
    public async Task Select_WhenCorrectionOutsidePeriod_ShouldCountNothing()
    {
        var (_, id, line) = await JoinedWithRecordingAsync("export-select-period");
        await CorrectAsync(id, line, at: Clock.GetUtcNow().AddDays(-60));

        (await ExportAsync(days: 30)).ShouldNotBeNull().Lines.ShouldBe(0);
        (await ExportAsync(days: 90)).ShouldNotBeNull().Lines.ShouldBe(1);
    }

    [Test]
    public async Task Select_WhenOnlyARestoreIsInThePeriod_ShouldCountTheLine()
    {
        var (_, id, line) = await JoinedWithRecordingAsync("export-select-restore");
        var original = await CorrectAsync(id, line, at: Clock.GetUtcNow().AddDays(-60));
        await CorrectAsync(id, line, kind: CorrectionKind.Restored, raw: "let us", undoes: original.Id);

        (await ExportAsync(days: 30)).ShouldNotBeNull().Lines.ShouldBe(1);
    }

    [Test]
    public async Task Select_WhenTwoPeople_ShouldCountTwoPeople()
    {
        var (_, first, firstLine) = await JoinedWithRecordingAsync("export-select-two-a");
        var (_, second, secondLine) = await JoinedWithRecordingAsync("export-select-two-b");
        await CorrectAsync(first, firstLine);
        await CorrectAsync(second, secondLine);

        var export = await ExportAsync();

        export.ShouldNotBeNull().Lines.ShouldBe(2);
        export.SummaryLabel.ShouldStartWith("2 corrected lines · ");
        export.SummaryLabel.ShouldEndWith(" · 2 people");
    }

    [Test]
    public async Task Select_WhenSplitCutALine_ShouldLeaveItOutAsSplitCut()
    {
        var (_, id, line) = await JoinedWithRecordingAsync("export-select-cut");
        await CorrectAsync(id, line, state: CorrectionState.Cut);

        (await ExportAsync()).ShouldNotBeNull().Lines.ShouldBe(0);
        var response = await Client.GetAsync("/api/admin/corrections/export?days=90");
        var zip = await ExportZip.ReadAsync(response);
        zip.Summary["left_out"]!.AsArray().Select(e => ($"{e!["reason"]}", (int)e["lines"]!)).ShouldBe([("split_cut", 1)]);
    }

    [Test]
    public async Task Select_WhenServerSwitchOff_ShouldAnswer409AndNoSummary()
    {
        var (_, id, line) = await JoinedWithRecordingAsync("export-select-off");
        await CorrectAsync(id, line);

        await WithServerSwitchAsync(false, async () =>
        {
            (await ExportAsync()).ShouldBeNull();
            (await Client.GetAsync("/api/admin/corrections/export?days=90")).StatusCode.ShouldBe(HttpStatusCode.Conflict);
        });
    }
}
