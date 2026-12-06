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
}
