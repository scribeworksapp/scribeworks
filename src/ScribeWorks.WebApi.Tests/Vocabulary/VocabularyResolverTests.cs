using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Vocabulary;
using ScribeWorks.WebApi.Tests.Cleanup;

namespace ScribeWorks.WebApi.Tests.Vocabulary;

[TestFixture]
public class VocabularyResolverTests : CleanupFixture
{
    protected override bool RunsCleanupWorker => false;

    private Guid _me;

    [SetUp]
    public async Task ClearAndFindMe()
    {
        await Seed.ClearVocabularyAsync();
        _me = await Seed.UserIdAsync(ADMIN_EMAIL);
    }

    private async Task<MergedVocabulary> ResolveAsync()
    {
        using var scope = Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<IVocabularyResolver>().ForUserAsync(_me);
    }

    [Test]
    public async Task VocabularyResolver_WhenBothListsHaveTheWord_ShouldUseMine()
    {
        var mine = await Seed.TermAsync(_me, "kubernetes", ["cube nets"]);
        await Seed.TermAsync(null, "Kubernetes", ["cube nets", "cooper netties"]);
        await Seed.TermAsync(null, "Jira", ["gyra"]);

        var merged = await ResolveAsync();

        var term = merged.Terms.Single(t => t.WriteAs.Equals("kubernetes", StringComparison.OrdinalIgnoreCase));
        term.TermId.ShouldBe(mine);
        term.List.ShouldBe("mine");
        term.OverridesServer.ShouldBeTrue();
        merged.Terms.Select(t => t.WriteAs).ShouldBe(["kubernetes", "Jira"]);
    }

    [Test]
    public async Task VocabularyResolver_WhenAFormIsInBothLists_ShouldGiveItToMine()
    {
        var mine = await Seed.TermAsync(_me, "Jira Cloud", ["gyra"]);
        var server = await Seed.TermAsync(null, "Jira", ["gyra", "jyra"]);

        var merged = await ResolveAsync();

        merged.Terms.Single(t => t.TermId == mine).HeardAs.ShouldBe(["gyra"]);
        merged.Terms.Single(t => t.TermId == server).HeardAs.ShouldBe(["jyra"]);
    }

    [Test]
    public async Task VocabularyResolver_WhenRowsReorder_ShouldKeepTheStamp()
    {
        await Seed.TermAsync(_me, "Alpha", ["a1", "a2"]);
        await Seed.TermAsync(null, "Beta", ["b1"]);
        var before = await ResolveAsync();

        // The same terms in the opposite insertion order, with the same ids and forms.
        var rows = before.Terms.Reverse().ToList();
        await Seed.ClearVocabularyAsync();
        foreach (var row in rows)
        {
            await Seed.TermAsync(row.List == "mine" ? _me : null, row.WriteAs, [.. row.HeardAs.Reverse()], id: row.TermId);
        }
        var after = await ResolveAsync();

        after.Stamp.ShouldBe(before.Stamp);
    }

    [Test]
    public async Task VocabularyResolver_WhenAWordChanges_ShouldChangeTheStamp()
    {
        await Seed.TermAsync(_me, "Alpha", ["a1"]);
        var before = await ResolveAsync();
        await Seed.TermAsync(_me, "Gamma", ["g1"]);

        (await ResolveAsync()).Stamp.ShouldNotBe(before.Stamp);
    }
}
