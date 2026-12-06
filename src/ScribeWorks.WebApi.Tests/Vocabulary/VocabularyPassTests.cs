using ScribeWorks.WebApi.Features.Vocabulary;

namespace ScribeWorks.WebApi.Tests.Vocabulary;

// Pure helper tests: the pass reads a merged list and text, nothing else.
[TestFixture]
public class VocabularyPassTests
{
    private static readonly Guid K8S = Guid.NewGuid();
    private static readonly Guid JIRA = Guid.NewGuid();

    private static MergedVocabulary List(params MergedTerm[] terms) => new(terms, VocabularyResolver.StampOf(terms));

    private static MergedTerm Term(Guid id, string writeAs, string list, params string[] heardAs) => new(id, writeAs, heardAs, list, false, null);

    [Test]
    public void VocabularyPass_WhenHeardAsIsTwoWords_ShouldReplaceAndReportOffsets()
    {
        var vocabulary = List(Term(K8S, "Kubernetes", "mine", "cooper netties"));

        var (text, fixes) = VocabularyPass.Apply("We run Cooper  netties and COOPER NETTIES today", vocabulary);

        // Two spaces in the first one: a form matches across single spaces only.
        text.ShouldBe("We run Cooper  netties and Kubernetes today");
        var fix = fixes.ShouldHaveSingleItem();
        fix.Start.ShouldBe(text.IndexOf("Kubernetes", StringComparison.Ordinal));
        fix.End.ShouldBe(fix.Start + "Kubernetes".Length);
        fix.TermId.ShouldBe(K8S);
        fix.HeardAs.ShouldBe("cooper netties");
        fix.WriteAs.ShouldBe("Kubernetes");
        fix.List.ShouldBe("mine");
    }

    [Test]
    public void VocabularyPass_WhenHeardAsIsInsideAWord_ShouldNotReplace()
    {
        var vocabulary = List(Term(JIRA, "Jira", "server", "gyra"));

        var (text, fixes) = VocabularyPass.Apply("Gyrate the gyras, not gyra's. Then Gyra.", vocabulary);

        text.ShouldBe("Gyrate the gyras, not gyra's. Then Jira.");
        fixes.ShouldHaveSingleItem().Start.ShouldBe(text.IndexOf("Jira", StringComparison.Ordinal));
    }

    [Test]
    public void VocabularyPass_WhenFormsOverlap_ShouldUseTheLongestFirstAndOffsetsInTheOutput()
    {
        var other = Guid.NewGuid();
        var vocabulary = List(Term(JIRA, "Jira", "mine", "gyra"), Term(other, "Jira Cloud", "mine", "gyra cloud"));

        var (text, fixes) = VocabularyPass.Apply("gyra then gyra cloud", vocabulary);

        text.ShouldBe("Jira then Jira Cloud");
        fixes.Select(f => (f.Start, f.End, f.TermId)).ShouldBe([(0, 4, JIRA), (10, 20, other)]);
    }

    [Test]
    public void VocabularyPass_WhenTermIsSpellingOnly_ShouldSkipIt()
    {
        var (text, fixes) = VocabularyPass.Apply("kubernetes", List(Term(K8S, "Kubernetes", "mine")));

        text.ShouldBe("kubernetes");
        fixes.ShouldBeEmpty();
    }
}
