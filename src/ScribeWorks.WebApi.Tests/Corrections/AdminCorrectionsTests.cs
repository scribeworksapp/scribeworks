using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Tests.Cleanup;

namespace ScribeWorks.WebApi.Tests.Corrections;

// The admin's Corrections page: the figures over the people who have joined, and the server switch. Corrections are arranged with
// CorrectionsSeed; the page is read through the public route.
[TestFixture]
public class AdminCorrectionsTests : CorrectionsFixture
{
    [SetUp]
    public async Task Reset()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.TranscriptCorrections.RemoveRange(await db.TranscriptCorrections.ToListAsync());
        db.VocabularyTerms.RemoveRange(await db.VocabularyTerms.ToListAsync());
        foreach (var user in await db.Users.Where(u => u.ImproveTranscriptionSince != null).ToListAsync())
        {
            user.ImproveTranscriptionSince = null;
        }

        await db.SaveChangesAsync();
    }

    private async Task<CorrectionsPageView> PageAsync() => (await Client.GetFromJsonAsync<CorrectionsPageView>("/api/admin/corrections?days=90"))!;

    private Task<TranscriptCorrection> CorrectAsync(Guid id, string before, string after, CorrectionKind kind = CorrectionKind.Misheard, CorrectionState state = CorrectionState.Applied)
        => CorrectionsSeed.AddAsync(Factory.Services, id, new TranscriptCorrection { RawBefore = before, RawAfter = after, Kind = kind, State = state }, after);

    private async Task DescribeAsync(Guid id, string? engine, string? language, int words)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var recording = await db.Recordings.SingleAsync(r => r.Id == id);
        recording.Engine = engine;
        recording.Language = language;
        recording.Words = words;
        await db.SaveChangesAsync();
    }

    [Test]
    public async Task Get_WhenNobodyJoined_ShouldBeEmpty()
    {
        var page = await PageAsync();

        page.Enabled.ShouldBeTrue();
        page.OffSinceLabel.ShouldBeNull();
        page.JoinedCount.ShouldBe(0);
        page.Totals.Total.ShouldBe(0);
        page.Totals.MisheardLabel.ShouldBe("0%");
        page.Words.ShouldBeEmpty();
        page.WordsTotal.ShouldBe(0);
        page.ByModel.ShouldBeEmpty();
        page.ByLanguage.ShouldBeEmpty();
        page.Recordings.ShouldBeEmpty();
    }

    [Test]
    public async Task Get_ShouldGroupHeardAsFormsUnderTheCorrectedWord()
    {
        var (_, id, _) = await JoinedWithRecordingAsync("admin-corrections-group");
        await CorrectAsync(id, "cube control", "kubectl");
        await CorrectAsync(id, "cube control", "kubectl");
        await CorrectAsync(id, "cube cuttle", "kubectl");
        await CorrectAsync(id, "post grass", "Postgres");
        await CorrectAsync(id, "Kate", "kate", CorrectionKind.Formatting);
        await CorrectAsync(id, "kubectl", "cube control", CorrectionKind.Restored);
        await CorrectAsync(id, "kubectl", "cube control", CorrectionKind.Undo);

        var page = await PageAsync();

        page.JoinedCount.ShouldBe(1);
        page.Totals.Total.ShouldBe(5);
        page.Totals.Misheard.ShouldBe(4);
        page.Totals.Formatting.ShouldBe(1);
        page.Totals.MisheardLabel.ShouldBe("80% of 5 corrections");
        page.Totals.FormattingLabel.ShouldBe("20%, not counted as mistakes");
        page.WordsTotal.ShouldBe(2);
        var kubectl = page.Words[0];
        kubectl.WriteAs.ShouldBe("kubectl");
        kubectl.Times.ShouldBe(3);
        kubectl.Recordings.ShouldBe(1);
        kubectl.HeardAs.Select(h => (h.Text, h.Times)).ToList().ShouldBe([("cube control", 2), ("cube cuttle", 1)]);
        page.Words[1].WriteAs.ShouldBe("Postgres");
    }

    [Test]
    public async Task Get_ShouldLeaveOutUndoneCorrections()
    {
        var (_, id, _) = await JoinedWithRecordingAsync("admin-corrections-undone");
        await CorrectAsync(id, "cube control", "kubectl");
        await CorrectAsync(id, "post grass", "Postgres", state: CorrectionState.Undone);

        var page = await PageAsync();

        page.Totals.Total.ShouldBe(1);
        page.Words.Select(w => w.WriteAs).ToList().ShouldBe(["kubectl"]);
    }

    [Test]
    public async Task Get_ShouldCountCutAndDetachedCorrections()
    {
        var (_, id, _) = await JoinedWithRecordingAsync("admin-corrections-cut");
        await CorrectAsync(id, "cube control", "kubectl");
        await CorrectAsync(id, "gee rpc", "gRPC", state: CorrectionState.Cut);
        await CorrectAsync(id, "kay eight s", "k8s", state: CorrectionState.Detached);

        var page = await PageAsync();

        page.Totals.Total.ShouldBe(3);
        page.Words.Select(w => w.WriteAs).Order().ToList().ShouldBe(["gRPC", "k8s", "kubectl"]);
    }

    [Test]
    public async Task Get_ShouldCountOnlyTheLastDays()
    {
        var (_, id, _) = await JoinedWithRecordingAsync("admin-corrections-window");
        await CorrectAsync(id, "cube control", "kubectl");
        var old = await CorrectAsync(id, "post grass", "Postgres");
        using (var scope = Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            (await db.TranscriptCorrections.SingleAsync(c => c.Id == old.Id)).At = Clock.GetUtcNow().AddDays(-100);
            await db.SaveChangesAsync();
        }

        var page = await PageAsync();

        page.Totals.Total.ShouldBe(1);
        page.Words.Select(w => w.WriteAs).ToList().ShouldBe(["kubectl"]);
    }

    [Test]
    public async Task Get_ByModel_ShouldKeepACorrectionUnderTheModelOfItsOwnRun()
    {
        var (_, id, _) = await JoinedWithRecordingAsync("admin-corrections-runs");
        await DescribeAsync(id, "Parakeet", "en", 1_000);
        Guid firstRun;
        using (var scope = Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var run = await db.TranscriptionRuns.Where(r => r.RecordingId == id).SingleAsync();
            run.Engine = "whisper-small";
            firstRun = run.Id;
            db.TranscriptionRuns.Add(new TranscriptionRun { Id = Guid.NewGuid(), RecordingId = id, CreatedAt = run.CreatedAt.AddHours(1), Source = TranscriptionRunSource.Again, Engine = "Parakeet" });
            await db.SaveChangesAsync();
        }

        await CorrectionsSeed.AddAsync(Factory.Services, id, new TranscriptCorrection { RawBefore = "cube control", RawAfter = "kubectl", Kind = CorrectionKind.Misheard, TranscriptionRunId = firstRun }, "kubectl");

        var page = await PageAsync();

        page.ByModel.ShouldBe([new CorrectionsByModelView("whisper-small", 1, 1_000, 1.0)]);
    }

    [Test]
    public async Task Get_ByLanguage_ShouldCountARowUnderItsOwnLanguage()
    {
        var (_, id, _) = await JoinedWithRecordingAsync("admin-corrections-language");
        await DescribeAsync(id, "whisper-small", "en", 1_000);
        await CorrectionsSeed.AddAsync(Factory.Services, id, new TranscriptCorrection { RawBefore = "sa wat dee", RawAfter = "sawasdee", Kind = CorrectionKind.Misheard, Language = "th" }, "sawasdee");

        var page = await PageAsync();

        page.ByLanguage.ShouldBe([new CorrectionsByLanguageView("Thai", 1, 1_000, 1.0)]);
    }

    [Test]
    public async Task Get_WhenRecordingIsOlderThanTheWindow_ShouldStillCountItsWords()
    {
        var (_, id, _) = await JoinedWithRecordingAsync("admin-corrections-old");
        await DescribeAsync(id, "whisper-small", "en", 4_000);
        using (var scope = Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            (await db.Recordings.SingleAsync(r => r.Id == id)).RecordedAt = Clock.GetUtcNow().AddDays(-400);
            await db.SaveChangesAsync();
        }

        await CorrectAsync(id, "cube control", "kubectl");

        var page = await PageAsync();

        page.ByModel.ShouldBe([new CorrectionsByModelView("whisper-small", 1, 4_000, 0.3)]);
    }

    [Test]
    public async Task Get_WhenWordsDifferOnlyByCase_ShouldGroupThemAndMatchTheServerVocabulary()
    {
        var (_, id, _) = await JoinedWithRecordingAsync("admin-corrections-case");
        await CorrectAsync(id, "cube control", "kubectl");
        await CorrectAsync(id, "Cube control", "Kubectl");
        await new CleanupSeed(Factory.Services, Clock).TermAsync(null, "KubeCtl");

        var page = await PageAsync();

        page.Words.Count.ShouldBe(1);
        page.Words[0].Times.ShouldBe(2);
        page.Words[0].HeardAs.Count.ShouldBe(1);
        page.Words[0].InServerVocabulary.ShouldBeTrue();
    }

    [Test]
    public async Task Get_WhenPersonTurnedOff_ShouldLeaveThemOut()
    {
        var (_, kept, _) = await JoinedWithRecordingAsync("admin-corrections-kept");
        var (gone, leaving, _) = await JoinedWithRecordingAsync("admin-corrections-leaving");
        using var goneClient = gone;
        await CorrectAsync(kept, "cube control", "kubectl");
        await CorrectAsync(leaving, "post grass", "Postgres");
        (await PageAsync()).Totals.Total.ShouldBe(2);

        (await gone.PutAsJsonAsync("/api/settings/improve-transcription", new SetImproveTranscriptionRequest(false))).EnsureSuccessStatusCode();
        var page = await PageAsync();

        page.JoinedCount.ShouldBe(1);
        page.Totals.Total.ShouldBe(1);
        page.Words.Select(w => w.WriteAs).ToList().ShouldBe(["kubectl"]);

        // D27: joining again counts the earlier corrections again.
        (await gone.PutAsJsonAsync("/api/settings/improve-transcription", new SetImproveTranscriptionRequest(true))).EnsureSuccessStatusCode();
        var rejoined = await PageAsync();

        rejoined.JoinedCount.ShouldBe(2);
        rejoined.Totals.Total.ShouldBe(2);
    }

    [Test]
    public async Task Get_ByModel_ShouldCountOnlyMisheardPer1000Words()
    {
        var (_, id, _) = await JoinedWithRecordingAsync("admin-corrections-model");
        await DescribeAsync(id, "whisper-small", "en", 2_000);
        await CorrectAsync(id, "cube control", "kubectl");
        await CorrectAsync(id, "post grass", "Postgres");
        await CorrectAsync(id, "Kate", "kate", CorrectionKind.Formatting);
        await CorrectAsync(id, "um so", "so", CorrectionKind.Cleanup);

        var page = await PageAsync();

        page.ByModel.ShouldBe([new CorrectionsByModelView("whisper-small", 2, 2_000, 1.0)]);
        page.ByLanguage.ShouldBe([new CorrectionsByLanguageView("English", 2, 2_000, 1.0)]);
        page.Totals.Total.ShouldBe(4);
    }

    [Test]
    public async Task Get_ShouldNotExposeRecordingTitles()
    {
        var (_, id, _) = await JoinedWithRecordingAsync("admin-corrections-titles");
        await DescribeAsync(id, "whisper-small", "en", 500);
        await CorrectAsync(id, "cube control", "kubectl");

        var response = await Client.GetAsync("/api/admin/corrections?days=90");
        var json = await response.Content.ReadAsStringAsync();

        var page = (await response.Content.ReadFromJsonAsync<CorrectionsPageView>())!;
        page.Recordings.Count.ShouldBe(1);
        page.Recordings[0].OwnerName.ShouldNotBeNullOrEmpty();
        page.Recordings[0].Model.ShouldBe("whisper-small");
        page.Recordings[0].Corrections.ShouldBe(1);
        json.ShouldNotContain("Plaud · 5 Dec 07:15");
        json.ShouldNotContain(id.ToString());
        json.ShouldNotContain("\"title\"", Case.Insensitive);
    }

    [Test]
    public async Task SetEnabled_WhenOff_ShouldHideFiguresAndKeepPeopleJoined()
    {
        var (_, id, _) = await JoinedWithRecordingAsync("admin-corrections-switch");
        await CorrectAsync(id, "cube control", "kubectl");

        await WithServerSwitchAsync(true, async () =>
        {
            var off = await (await Client.PutAsJsonAsync("/api/admin/corrections/settings", new SetCorrectionsEnabledRequest(false))).Content.ReadFromJsonAsync<CorrectionsPageView>();

            off!.Enabled.ShouldBeFalse();
            off.OffSinceLabel.ShouldBe("Off since 2 Jan 2026");
            off.JoinedCount.ShouldBe(1);
            off.Totals.Total.ShouldBe(0);
            off.Words.ShouldBeEmpty();
            off.Recordings.ShouldBeEmpty();
            (await PageAsync()).Enabled.ShouldBeFalse();

            var on = await (await Client.PutAsJsonAsync("/api/admin/corrections/settings", new SetCorrectionsEnabledRequest(true))).Content.ReadFromJsonAsync<CorrectionsPageView>();

            on!.Enabled.ShouldBeTrue();
            on.OffSinceLabel.ShouldBeNull();
            on.JoinedCount.ShouldBe(1);
            on.Totals.Total.ShouldBe(1);
        });
    }

    [Test]
    public async Task Get_WhenWordInServerVocabulary_ShouldSaySo()
    {
        var (_, id, _) = await JoinedWithRecordingAsync("admin-corrections-vocab");
        await CorrectAsync(id, "post grass", "Postgres");
        await CorrectAsync(id, "cube control", "kubectl");
        await new CleanupSeed(Factory.Services, Clock).TermAsync(null, "Postgres");

        var page = await PageAsync();

        page.Words.Single(w => w.WriteAs == "Postgres").InServerVocabulary.ShouldBeTrue();
        page.Words.Single(w => w.WriteAs == "kubectl").InServerVocabulary.ShouldBeFalse();
    }

    [TestCase(int.MaxValue)]
    [TestCase(-5)]
    [TestCase(0)]
    public async Task Get_WhenDaysIsOutOfRange_ShouldAnswerInsteadOfFailing(int days)
    {
        var (_, id, _) = await JoinedWithRecordingAsync($"admin-corrections-days-{days}");
        await CorrectAsync(id, "cube control", "kubectl");

        var response = await Client.GetAsync($"/api/admin/corrections?days={days}");

        ((int)response.StatusCode).ShouldBe(200);
        (await response.Content.ReadFromJsonAsync<CorrectionsPageView>())!.Enabled.ShouldBeTrue();
    }

    [Test]
    public async Task Get_WhenWordsDifferOnlyByCase_ShouldShowTheSpellingWrittenMostOftenWhateverTheOrder()
    {
        var (_, id, _) = await JoinedWithRecordingAsync("admin-corrections-spelling");
        await CorrectAsync(id, "cube control", "Kubectl");
        await CorrectAsync(id, "cube cuttle", "kubectl");
        await CorrectAsync(id, "cube cuddle", "kubectl");

        (await PageAsync()).Words.Single().WriteAs.ShouldBe("kubectl");
    }

    [Test]
    public async Task Get_ByModel_ShouldCountADetachedCorrectionUnderItsOwnRunsModel()
    {
        var (_, id, _) = await JoinedWithRecordingAsync("admin-corrections-detached-run");
        await DescribeAsync(id, "Parakeet", "en", 1_000);
        Guid firstRun;
        using (var scope = Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var run = await db.TranscriptionRuns.Where(r => r.RecordingId == id).SingleAsync();
            run.Engine = "whisper-small";
            firstRun = run.Id;
            db.TranscriptionRuns.Add(new TranscriptionRun { Id = Guid.NewGuid(), RecordingId = id, CreatedAt = run.CreatedAt.AddHours(1), Source = TranscriptionRunSource.Again, Engine = "Parakeet" });
            await db.SaveChangesAsync();
        }

        await CorrectionsSeed.AddAsync(Factory.Services, id, new TranscriptCorrection { RawBefore = "cube control", RawAfter = "kubectl", Kind = CorrectionKind.Misheard, State = CorrectionState.Detached, TranscriptionRunId = firstRun }, "kubectl");

        (await PageAsync()).ByModel.Select(m => (m.Model, m.Corrections)).ToList().ShouldBe([("whisper-small", 1)]);
    }

    [Test]
    public async Task Get_WhenPersonWasRejected_ShouldLeaveThemOut()
    {
        var (_, kept, _) = await JoinedWithRecordingAsync("admin-corrections-rejected-kept");
        var (_, rejected, _) = await JoinedWithRecordingAsync("admin-corrections-rejected-gone");
        await CorrectAsync(kept, "cube control", "kubectl");
        await CorrectAsync(rejected, "post grass", "Postgres");
        using (var scope = Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var owner = await db.Recordings.Where(r => r.Id == rejected).Select(r => r.UserId).SingleAsync();
            (await db.Users.SingleAsync(u => u.Id == owner)).State = UserState.Rejected;
            await db.SaveChangesAsync();
        }

        var page = await PageAsync();

        page.Totals.Total.ShouldBe(1);
        page.Words.Select(w => w.WriteAs).ToList().ShouldBe(["kubectl"]);
    }
}
