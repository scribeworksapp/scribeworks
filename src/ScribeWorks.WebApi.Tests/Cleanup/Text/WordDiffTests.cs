using ScribeWorks.WebApi.Features.Cleanup.Text;

namespace ScribeWorks.WebApi.Tests.Cleanup.Text;

// Unit tests for a pure helper (the one allowed kind besides black-box API tests).
[TestFixture]
public class WordDiffTests
{
    private static readonly FixSpan[] NoFixes = [];

    private static string Show(IEnumerable<DiffToken> tokens) =>
        string.Join(" ", tokens.Select(t => t.Kind switch
        {
            DiffKind.Same => t.Text,
            DiffKind.Removed => $"-{t.Text}",
            DiffKind.Added => $"+{t.Text}",
            _ => $"[{t.Text}<{t.HeardAs}]",
        }));

    [Test]
    public void WordDiff_WhenOnlyCaseAndPunctuationChange_ShouldMarkNothing()
    {
        var tokens = WordDiff.Diff("so we met on monday and it went well", "So we met on Monday, and it went well.", NoFixes);

        tokens.ShouldAllBe(t => t.Kind == DiffKind.Same);
        Show(tokens).ShouldBe("So we met on Monday, and it went well.");
    }

    [Test]
    public void WordDiff_WhenFillersAreRemoved_ShouldMarkThemRemoved()
    {
        var tokens = WordDiff.Diff("um so we uh shipped it", "So we shipped it.", NoFixes);

        Show(tokens).ShouldBe("-um So we -uh shipped it.");
    }

    [Test]
    public void WordDiff_WhenAFixReplacesTwoWords_ShouldShowOneVocabTokenAndNoRemovals()
    {
        const string clean = "We use New Relic daily.";
        var fix = new FixSpan(clean.IndexOf("New", StringComparison.Ordinal), clean.IndexOf(" daily", StringComparison.Ordinal), "new relick");

        var tokens = WordDiff.Diff("we use new relick daily", clean, [fix]);

        Show(tokens).ShouldBe("We use [New Relic<new relick] daily.");
        tokens.ShouldNotContain(t => t.Kind == DiffKind.Removed);
    }

    [Test]
    public void WordDiff_WhenAFixOnlyChangesCasing_ShouldStillTagItAsVocab()
    {
        const string clean = "Deploy to Kubernetes now";
        var fix = new FixSpan(10, 20, "kubernetes");

        Show(WordDiff.Diff("deploy to kubernetes now", clean, [fix])).ShouldBe("Deploy to [Kubernetes<kubernetes] now");
    }

    [Test]
    public void WordDiff_WhenTextHasNoSpaces_ShouldDiffByCharacter()
    {
        var tokens = WordDiff.Diff("我们今天开会", "我们明天开会。", NoFixes);

        Show(tokens).ShouldBe("我 们 -今 +明 天 开 会。");
    }

    [Test]
    public void WordDiff_WhenThaiToneMarksChange_ShouldMarkTheCharacter()
    {
        var tokens = WordDiff.Diff("ไม่ใช่", "ไม้ใช่", NoFixes);

        tokens.Count(t => t.Kind == DiffKind.Removed).ShouldBe(1);
        tokens.Count(t => t.Kind == DiffKind.Added).ShouldBe(1);
    }

    [Test]
    public void WordDiff_Count_ShouldCountARewriteOnce()
    {
        var tokens = WordDiff.Diff("the big dog barked um loudly", "A large dog barked loudly", NoFixes);

        Show(tokens).ShouldBe("-the -big +A +large dog barked -um loudly");
        WordDiff.Count(tokens).ShouldBe((3, 1));
    }

    [Test]
    public void WordDiff_WhenBothTextsAreEmpty_ShouldReturnNoTokens()
    {
        WordDiff.Diff("", "", NoFixes).ShouldBeEmpty();
    }
}
