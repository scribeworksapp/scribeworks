using ScribeWorks.WebApi.Features.Summaries.Engine;

namespace ScribeWorks.WebApi.Tests.Summaries.Engine;

[TestFixture]
public class PromptBuilderTests
{
    [Test]
    public void Prompt_WhenThaiTranscript_ShouldAskForThai()
    {
        var transcript = EngineFixtures.Transcript(2, "th");
        var part = TranscriptSplitter.Split(transcript.Segments, 5000)[0];

        var messages = PromptBuilder.Summary(EngineFixtures.Meeting, transcript, part);

        messages[0].Content.ShouldContain("Write in Thai");
    }

    [TestCase("bg", "Bulgarian")]
    [TestCase("yue", "Cantonese")]
    [TestCase("tr", "Turkish")]
    [TestCase("th-TH", "Thai")]
    [TestCase("xx", "the transcript's language")]
    public void LanguagePhrase_ShouldNameEveryLanguageThePhoneCanSend(string code, string expected)
    {
        PromptBuilder.LanguagePhrase(code).ShouldBe(expected);
    }

    [Test]
    public void Prompt_WhenNoLanguage_ShouldAskForTheTranscriptsLanguage()
    {
        var transcript = EngineFixtures.Transcript(2, null);
        var part = TranscriptSplitter.Split(transcript.Segments, 5000)[0];

        PromptBuilder.Summary(EngineFixtures.Meeting, transcript, part)[0].Content.ShouldContain("the transcript's language");
    }

    [Test]
    public void Prompt_ShouldListSectionsInOrderAndTimedLines()
    {
        var transcript = EngineFixtures.Transcript(2);
        var part = TranscriptSplitter.Split(transcript.Segments, 5000)[0];

        var messages = PromptBuilder.Summary(EngineFixtures.Meeting, transcript, part);

        var system = messages[0].Content;
        system.IndexOf("## Overview", StringComparison.Ordinal).ShouldBeLessThan(system.IndexOf("## Key points", StringComparison.Ordinal));
        system.ShouldContain("Be brief.");
        system.ShouldContain("No owner said");
        messages[1].Content.ShouldContain("Weekly sync");
        messages[1].Content.ShouldContain("[01:00] ");
    }

    [Test]
    public void Prompt_ShouldNeverContainAudioFields()
    {
        var transcript = EngineFixtures.Transcript(2);
        var part = TranscriptSplitter.Split(transcript.Segments, 5000)[0];

        var all = PromptBuilder.Summary(EngineFixtures.Meeting, transcript, part)
            .Concat(PromptBuilder.PartNotes(EngineFixtures.Meeting, transcript, part, 2))
            .Concat(PromptBuilder.Combine(EngineFixtures.Meeting, transcript, ["a", "b"], true))
            .Select(m => m.Content);

        all.ShouldAllBe(c => !c.Contains("audio", StringComparison.OrdinalIgnoreCase));
    }

    [Test]
    public void Prompt_ShouldAskForTheTitleLineOnlyInTheSingleAndFinalCombinePrompts()
    {
        var transcript = EngineFixtures.Transcript(2);
        var part = TranscriptSplitter.Split(transcript.Segments, 5000)[0];
        const string rule = "\"Title: <a short title";

        var single = PromptBuilder.Summary(EngineFixtures.Meeting, transcript, part)[0].Content;
        var notes = PromptBuilder.PartNotes(EngineFixtures.Meeting, transcript, part, 2)[0].Content;
        var round = PromptBuilder.Combine(EngineFixtures.Meeting, transcript, ["a", "b"], false)[0].Content;
        var final = PromptBuilder.Combine(EngineFixtures.Meeting, transcript, ["a", "b"], true)[0].Content;

        single.ShouldContain(rule);
        single.Split(rule).Length.ShouldBe(2);
        single.ShouldContain("at most 80 characters");
        final.ShouldContain(rule);
        notes.ShouldNotContain(rule);
        round.ShouldNotContain(rule);
    }

    [Test]
    public void Prompt_WhenLinesCarrySpeakers_ShouldRenderThemAndAskForTheSpeakerAsOwner()
    {
        var transcript = EngineFixtures.Transcript(2) with
        {
            Segments = [new(0, 60_000, 90_000, "I'll send the notes.", "Joel"), new(1, 90_000, 100_000, "Thanks.", "Speaker 2")],
        };
        var part = TranscriptSplitter.Split(transcript.Segments, 5000)[0];

        var messages = PromptBuilder.Summary(EngineFixtures.Meeting, transcript, part);

        messages[1].Content.ShouldContain("[01:00] Joel: I'll send the notes.");
        messages[1].Content.ShouldContain("[01:30] Speaker 2: Thanks.");
        messages[0].Content.ShouldContain("written exactly as that speaker's name appears");
        messages[0].Content.ShouldContain("No owner said");
    }

    [Test]
    public void Prompt_WhenLinesHaveNoSpeakers_ShouldBeUnchanged()
    {
        var transcript = EngineFixtures.Transcript(2);
        var part = TranscriptSplitter.Split(transcript.Segments, 5000)[0];

        var messages = PromptBuilder.Summary(EngineFixtures.Meeting, transcript, part);

        messages[0].Content.ShouldNotContain("speaker's name");
        messages[1].Content.ShouldContain("one \"[time] text\" line per segment");
    }
}
