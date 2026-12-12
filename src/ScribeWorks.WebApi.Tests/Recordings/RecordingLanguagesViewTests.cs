using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Tests.Recordings;

// The pure side of the languages view; the same 81/19 numbers as the phone's heard.test.ts.
[TestFixture]
public class RecordingLanguagesViewTests
{
    private const string English = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen";

    // 18 Thai characters with no spaces: 4 speech words at 4.5 characters a word.
    private static readonly string Thai = string.Concat(Enumerable.Repeat("สวัสดี", 3));

    private static Recording Recording(string? language, params RecordingLanguageSpan[] spans)
        => new() { SourceName = "x", ExternalId = "x", Title = "x", Language = language, Languages = spans.Length == 0 ? null : spans };

    private static RecordingSegment Line(string text, string? language) => new() { Text = text, Language = language };

    [Test]
    public void For_WhenEnglishAndThai_ShouldShare81And19()
    {
        var view = RecordingLanguages.For(Recording("en"), [Line(English, "en"), Line(Thai, "th")]);

        view.ShouldNotBeNull();
        view.Label.ShouldBe("English, Thai");
        view.Mixed.ShouldBeTrue();
        view.HeardLabel.ShouldBe("Heard: English 81% · Thai 19% of the words");
        view.MainLabel.ShouldBe("English");
    }

    [Test]
    public void For_WhenJapaneseAndEnglish_ShouldCountKanaByCharacters()
    {
        // 20 kana at 2.5 per word = 8 words against 8 English words.
        var view = RecordingLanguages.For(Recording("ja"), [Line("あいうえおかきくけこさしすせそたちつてと", "ja"), Line("one two three four five six seven eight", "en")]);

        view!.Label.ShouldBe("Japanese, English");
        view.HeardLabel.ShouldBe("Heard: Japanese 50% · English 50% of the words");
        view.MainLabel.ShouldBe("Japanese");
    }

    [Test]
    public void For_WhenSharesAreFractions_ShouldAddUpTo100AndSayUnderOne()
    {
        var thirds = RecordingLanguages.For(Recording("en"), [Line("a b", "en"), Line("c d", "de"), Line("e f", "fr")]);
        var tiny = RecordingLanguages.For(Recording("en"), [Line(string.Join(' ', Enumerable.Repeat("w", 300)), "en"), Line("x", "de")]);

        thirds!.HeardLabel.ShouldBe("Heard: English 34% · German 33% · French 33% of the words");
        tiny!.HeardLabel.ShouldBe("Heard: English 100% · German under 1% of the words");
    }

    [Test]
    public void For_WhenNoSpansAndNoLineLanguages_ShouldBeNull()
    {
        RecordingLanguages.For(Recording("en"), [Line("a b c", null)]).ShouldBeNull();
    }

    [Test]
    public void Tagger_WhenMixed_ShouldTagOnlyLinesOutsideTheMainLanguage()
    {
        var recording = Recording("en-US");
        var lines = new[] { Line(English, "en"), Line(Thai, "th"), Line("hi", null) };
        var tag = RecordingLanguages.Tagger(recording, lines, RecordingLanguages.For(recording, lines));

        lines.Select(tag).ShouldBe([null, "TH", null]);
    }
}
