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

    private static readonly Guid AcmeId = Guid.NewGuid();

    private static TranscriptInput WithTags(int minutes = 2)
        => EngineFixtures.Transcript(minutes) with
        {
            Tags = [new(AcmeId, "Acme rollout", "Anything about the Acme launch."), new(Guid.NewGuid(), "1:1", "One-to-one meetings.")],
        };

    [Test]
    public void Summary_WithNoTags_ShouldBeByteForByteAsBefore()
    {
        var plain = EngineFixtures.Transcript(2);
        var part = TranscriptSplitter.Split(plain.Segments, 5000)[0];
        var before = PromptBuilder.Summary(EngineFixtures.Meeting, plain, part);

        var empty = PromptBuilder.Summary(EngineFixtures.Meeting, plain with { Tags = [] }, part);
        var final = PromptBuilder.Combine(EngineFixtures.Meeting, plain, ["a", "b"], true);
        var finalEmpty = PromptBuilder.Combine(EngineFixtures.Meeting, plain with { Tags = [] }, ["a", "b"], true);

        empty.Select(m => m.Content).ShouldBe(before.Select(m => m.Content));
        finalEmpty.Select(m => m.Content).ShouldBe(final.Select(m => m.Content));
        before[0].Content.ShouldNotContain("Tags");
        before[0].Content.ShouldEndWith("Reply with the Markdown only.\n");
        final[0].Content.ShouldNotContain("Tags");
        final[0].Content.ShouldEndWith("Reply with the Markdown only.\n");
    }

    [Test]
    public void Summary_WithTags_ShouldAskForTheSecondLineAndListThem()
    {
        var transcript = WithTags();
        var part = TranscriptSplitter.Split(transcript.Segments, 5000)[0];

        var system = PromptBuilder.Summary(EngineFixtures.Meeting, transcript, part)[0].Content;
        var final = PromptBuilder.Combine(EngineFixtures.Meeting, transcript, ["a", "b"], true)[0].Content;

        foreach (var content in new[] { system, final })
        {
            content.ShouldContain("- The second line is \"Tags: <names from the list of tags below that fit the recording, at most 5, separated by commas, each copied exactly>\". Write \"Tags: none\" if nothing fits. Never translate or change a name, and never make one up.\n");
            content.ShouldEndWith("Reply with the Markdown only.\n\nTags:\nAcme rollout: Anything about the Acme launch.\n1:1: One-to-one meetings.\n");
            content.IndexOf("- The second line", StringComparison.Ordinal).ShouldBeGreaterThan(content.IndexOf("- The first line", StringComparison.Ordinal));
            content.IndexOf("- The second line", StringComparison.Ordinal).ShouldBeLessThan(content.IndexOf("- Use only the headings", StringComparison.Ordinal));
        }
    }

    [Test]
    public void PartNotes_WithTags_ShouldNotMentionThem()
    {
        var transcript = WithTags();
        var part = TranscriptSplitter.Split(transcript.Segments, 5000)[0];

        var messages = PromptBuilder.PartNotes(EngineFixtures.Meeting, transcript, part, 2);

        messages.ShouldAllBe(m => !m.Content.Contains("Tags") && !m.Content.Contains("Acme rollout"));
    }

    [Test]
    public void Combine_WhenNotFinal_ShouldNotMentionThem()
    {
        var messages = PromptBuilder.Combine(EngineFixtures.Meeting, WithTags(), ["a", "b"], false);

        messages.ShouldAllBe(m => !m.Content.Contains("Tags") && !m.Content.Contains("Acme rollout"));
    }
}
