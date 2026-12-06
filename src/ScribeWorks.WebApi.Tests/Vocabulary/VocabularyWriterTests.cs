using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Vocabulary;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Tests.Cleanup;

namespace ScribeWorks.WebApi.Tests.Vocabulary;

[TestFixture]
public class VocabularyWriterTests : CleanupFixture
{
    protected override bool RunsCleanupWorker => false;

    private Guid _me;

    [SetUp]
    public async Task ClearAndFindMe()
    {
        await Seed.ClearVocabularyAsync();
        _me = await Seed.UserIdAsync(ADMIN_EMAIL);
    }

    private async Task<T> WithWriterAsync<T>(Func<VocabularyWriter, AppDbContext, Task<T>> action)
    {
        using var scope = Factory.Services.CreateScope();
        return await action(scope.ServiceProvider.GetRequiredService<VocabularyWriter>(), scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    private Task RunAsync(Func<VocabularyWriter, Task> action) => WithWriterAsync(async (w, _) =>
    {
        await action(w);
        return 0;
    });

    private Task<WriteOutcome> AddAsync(string writeAs, string[] forms, Guid? owner = null, bool server = false) =>
        WithWriterAsync((w, _) => w.AddAsync(server ? null : owner ?? _me, writeAs, forms, null, VocabularySource.Typed, _me));

    private Task<List<VocabularyHeardAs>> FormsOfAsync(Guid termId) =>
        WithWriterAsync((_, db) => db.VocabularyHeardAs.AsNoTracking().Where(f => f.TermId == termId).OrderBy(f => f.Text).ToListAsync());

    [Test]
    public async Task VocabularyWriter_WhenTermIsNew_ShouldStoreTrimmedLowerCaseForms()
    {
        var outcome = await AddAsync("  Kubernetes ", ["  Cube Nets", "cube   nets", " ", "cooper netties"]);

        outcome.Kind.ShouldBe(WriteKind.New);
        outcome.NewForms.ShouldBe(2);
        outcome.Term.WriteAs.ShouldBe("Kubernetes");
        (await FormsOfAsync(outcome.Term.Id)).Select(f => f.Text).ShouldBe(["cooper netties", "cube nets"]);
    }

    [Test]
    public async Task VocabularyWriter_WhenWriteAsExists_ShouldAddOnlyNewForms()
    {
        var first = await AddAsync("Kubernetes", ["cube nets"]);
        Clock.Advance(TimeSpan.FromMinutes(5));

        var second = await AddAsync("kubernetes", ["Cube Nets", "cooper netties"]);
        var third = await AddAsync("KUBERNETES", ["cube nets"]);

        second.Kind.ShouldBe(WriteKind.AddedHeardAs);
        second.NewForms.ShouldBe(1);
        second.Term.Id.ShouldBe(first.Term.Id);
        third.Kind.ShouldBe(WriteKind.Unchanged);
        third.Term.Id.ShouldBe(first.Term.Id);
        var forms = await FormsOfAsync(first.Term.Id);
        forms.Select(f => f.Text).ShouldBe(["cooper netties", "cube nets"]);
        forms.Single(f => f.Text == "cooper netties").AddedAt.ShouldBe(Clock.GetUtcNow());
        forms.Single(f => f.Text == "cube nets").AddedAt.ShouldBe(Clock.GetUtcNow() - TimeSpan.FromMinutes(5));
    }

    [Test]
    public async Task VocabularyWriter_WhenSameWordIsInAnotherList_ShouldMakeAnotherTerm()
    {
        var mine = await AddAsync("Jira", ["gyra"]);
        var server = await AddAsync("Jira", ["gyra"], server: true);

        server.Kind.ShouldBe(WriteKind.New);
        server.Term.Id.ShouldNotBe(mine.Term.Id);
        server.Term.OwnerUserId.ShouldBeNull();
    }

    [TestCase("")]
    [TestCase("   ")]
    public async Task VocabularyWriter_WhenWriteAsIsBlank_ShouldThrowBadRequest(string writeAs)
    {
        var thrown = await Should.ThrowAsync<BadRequestException>(() => AddAsync(writeAs, ["x"]));

        thrown.Field.ShouldBe("writeAs");
    }

    [Test]
    public async Task VocabularyWriter_Update_ShouldKeepAddedAtOfKeptForms()
    {
        var term = (await AddAsync("Nguyen", ["win", "nwin"])).Term;
        Clock.Advance(TimeSpan.FromHours(1));

        await RunAsync(w => w.UpdateAsync(_me, term.Id, "Nguyễn", ["nwin", "when"], "Dr", CancellationToken.None));

        var forms = await FormsOfAsync(term.Id);
        forms.Select(f => f.Text).ShouldBe(["nwin", "when"]);
        forms.Single(f => f.Text == "nwin").AddedAt.ShouldBe(Clock.GetUtcNow() - TimeSpan.FromHours(1));
        forms.Single(f => f.Text == "when").AddedAt.ShouldBe(Clock.GetUtcNow());
        var stored = await WithWriterAsync((_, db) => db.VocabularyTerms.AsNoTracking().SingleAsync(t => t.Id == term.Id));
        stored.WriteAs.ShouldBe("Nguyễn");
        stored.Note.ShouldBe("Dr");
    }

    [Test]
    public async Task VocabularyWriter_WhenUpdateClashesWithAnotherTerm_ShouldThrowConflict()
    {
        await AddAsync("Jira", []);
        var other = (await AddAsync("Confluence", [])).Term;

        await Should.ThrowAsync<ConflictException>(() =>
            RunAsync(w => w.UpdateAsync(_me, other.Id, "jira", [], null, CancellationToken.None)));
    }

    [Test]
    public async Task VocabularyWriter_WhenTermIsNotInThatList_ShouldThrowNotFound()
    {
        var server = (await AddAsync("Jira", ["gyra"], server: true)).Term;

        await Should.ThrowAsync<NotFoundException>(() => RunAsync(w => w.DeleteAsync(_me, server.Id, CancellationToken.None)));
        await Should.ThrowAsync<NotFoundException>(() =>
            RunAsync(w => w.UpdateAsync(_me, server.Id, "Jira", [], null, CancellationToken.None)));
    }

    [Test]
    public async Task VocabularyWriter_Delete_ShouldRemoveFormsAndApplications()
    {
        var recordingId = await UploadAsync();
        var term = (await AddAsync("Kubernetes", ["cube nets"])).Term;
        var keep = (await AddAsync("Jira", ["gyra"])).Term;
        await Seed.ApplicationAsync(term.Id, recordingId, 2);
        await Seed.ApplicationAsync(keep.Id, recordingId, 1);

        await RunAsync(w => w.DeleteAsync(_me, term.Id, CancellationToken.None));

        await WithWriterAsync(async (_, db) =>
        {
            (await db.VocabularyTerms.AnyAsync(t => t.Id == term.Id)).ShouldBeFalse();
            (await db.VocabularyHeardAs.AnyAsync(f => f.TermId == term.Id)).ShouldBeFalse();
            (await db.VocabularyApplications.AnyAsync(a => a.TermId == term.Id)).ShouldBeFalse();
            (await db.VocabularyHeardAs.CountAsync(f => f.TermId == keep.Id)).ShouldBe(1);
            (await db.VocabularyApplications.CountAsync(a => a.TermId == keep.Id)).ShouldBe(1);
            return 0;
        });
    }
}
