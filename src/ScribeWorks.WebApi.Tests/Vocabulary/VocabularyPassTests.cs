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

    [Test]
    public void VocabularyPass_WhenFormIsInsideUnspacedThai_ShouldReplaceAndReportOffsets()
    {
        var grafana = Guid.NewGuid();
        var vocabulary = List(Term(grafana, "Grafana", "mine", "กราฟานา"));

        var (text, fixes) = VocabularyPass.Apply("แล้วก็แดชบอร์ดของกราฟานายังช้าอยู่นิดหน่อย", vocabulary);

        text.ShouldBe("แล้วก็แดชบอร์ดของGrafanaยังช้าอยู่นิดหน่อย");
        var fix = fixes.ShouldHaveSingleItem();
        fix.Start.ShouldBe(text.IndexOf("Grafana", StringComparison.Ordinal));
        fix.End.ShouldBe(fix.Start + "Grafana".Length);
        fix.HeardAs.ShouldBe("กราฟานา");
    }

    [Test]
    public void VocabularyPass_WhenLatinFormHasThaiLettersOnBothSides_ShouldReplace()
    {
        var postgres = Guid.NewGuid();
        var vocabulary = List(Term(postgres, "Postgres", "mine", "post gres"));

        var (text, _) = VocabularyPass.Apply("ใช้post gresและ", vocabulary);

        text.ShouldBe("ใช้Postgresและ");
    }

    [Test]
    public void VocabularyPass_WhenThaiMarkFollowsTheForm_ShouldNotReplace()
    {
        var vocabulary = List(Term(Guid.NewGuid(), "Grafana", "mine", "กราฟาน"));

        // ั and the tone mark ่ belong to the last letter of the form.
        VocabularyPass.Apply("ของกราฟานั", vocabulary).Text.ShouldBe("ของกราฟานั");
        VocabularyPass.Apply("ของกราฟาน่า", vocabulary).Text.ShouldBe("ของกราฟาน่า");
    }

    [TestCase("ミニオを使います", "ミニオ", "MinIO", "MinIOを使います")]
    [TestCase("我们用库伯内特斯部署", "库伯内特斯", "Kubernetes", "我们用Kubernetes部署")]
    public void VocabularyPass_WhenFormIsInsideJapaneseOrChinese_ShouldReplace(string input, string heard, string writeAs, string expected)
    {
        var vocabulary = List(Term(Guid.NewGuid(), writeAs, "mine", heard));

        VocabularyPass.Apply(input, vocabulary).Text.ShouldBe(expected);
    }

    [Test]
    public void VocabularyPass_WhenLatinFormIsInsideAnotherLatinWordNextToThai_ShouldStillNotReplace()
    {
        var vocabulary = List(Term(Guid.NewGuid(), "Go", "mine", "go"));

        VocabularyPass.Apply("ใช้ google และ ใช้go", vocabulary).Text.ShouldBe("ใช้ google และ ใช้Go");
    }
}
