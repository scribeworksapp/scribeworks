using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Features.Tags;

namespace ScribeWorks.WebApi.Tests.Summaries.Engine;

// A deliberate exception to "unit tests only for pure helpers": the engine has no HTTP surface of its own.
[TestFixture]
public class SummaryEngineTests
{
    private const string Done = "## Overview\nAll good.\n## Key points\n- A point [00:10]\n";

    [Test]
    public async Task Summarise_WhenFitsOnePart_ShouldAskOnceAndNotCombine()
    {
        var client = new ScriptedLlmClient((_, _) => Done);
        var progress = new EngineFixtures.Recorder();

        var result = await new SummaryEngine(client).SummariseAsync(
            EngineFixtures.Meeting, EngineFixtures.Transcript(5), EngineFixtures.Route(8192), EngineFixtures.Run(), [], progress, CancellationToken.None);

        client.Calls.Count.ShouldBe(1);
        result.Parts.ShouldBe(1);
        result.Markdown.ShouldContain("## Key points");
        progress.Reports.ShouldNotContain(r => r.Phase == PartPhase.Combining);
        progress.Reports.Count(r => r.Finished != null).ShouldBe(1);
    }

    [Test]
    public async Task Summarise_WhenReplyOpensWithATitleLine_ShouldTakeItOutOfTheMarkdown()
    {
        var client = new ScriptedLlmClient((_, _) => "Title: \"Weekly planning.\"\n" + Done);

        var result = await new SummaryEngine(client).SummariseAsync(
            EngineFixtures.Meeting, EngineFixtures.Transcript(5), EngineFixtures.Route(8192), EngineFixtures.Run(), [], new EngineFixtures.Recorder(), CancellationToken.None);

        result.SuggestedTitle.ShouldBe("Weekly planning");
        result.Markdown.ShouldNotContain("Title:");
        result.Markdown.ShouldStartWith("## Overview");
    }

    [Test]
    public async Task Summarise_WhenPartsSaved_ShouldResumeAtFirstMissingPart()
    {
        var transcript = EngineFixtures.Transcript(120);
        var route = EngineFixtures.Route(8192);
        var parts = TranscriptSplitter.Split(transcript.Segments, TokenEstimate.PartBudgetTokens(8192));
        var saved = parts.Take(2).Select(p => new PartNote(p.Index, p.FirstSegmentIndex, p.LastSegmentIndex, "saved notes")).ToList();
        var client = new ScriptedLlmClient((_, _) => Done);
        var progress = new EngineFixtures.Recorder();

        await new SummaryEngine(client).SummariseAsync(EngineFixtures.Meeting, transcript, route, EngineFixtures.Run(), saved, progress, CancellationToken.None);

        // Parts left (each one request) plus one combine.
        client.Calls.Count.ShouldBe(parts.Count - 2 + 1);
        client.Calls[0][1].Content.ShouldContain($"Part 3 of {parts.Count}");
        progress.Reports.Where(r => r.Finished != null).Select(r => r.Finished!.Index).ShouldBe(Enumerable.Range(2, parts.Count - 2));
    }

    [Test]
    public async Task Summarise_WhenCombinedNotesTooLong_ShouldCombineInRounds()
    {
        var transcript = EngineFixtures.Transcript(120);
        var budget = TokenEstimate.PartBudgetTokens(8192);
        var partCount = TranscriptSplitter.Split(transcript.Segments, budget).Count;
        // Every part's notes fill most of a request, so the merge cannot happen in one go.
        var big = Done + new string('n', budget * 3);
        var client = new ScriptedLlmClient((messages, n) => n <= partCount || messages[0].Content.Contains("shorter combined notes") ? big[..(big.Length / 2)] : Done);

        var result = await new SummaryEngine(client).SummariseAsync(
            EngineFixtures.Meeting, transcript, EngineFixtures.Route(8192), EngineFixtures.Run(), [], new EngineFixtures.Recorder(), CancellationToken.None);

        client.Calls.Count(c => c[0].Content.Contains("shorter combined notes")).ShouldBeGreaterThan(0);
        client.Calls.Count(c => c[0].Content.Contains("one finished summary")).ShouldBe(1);
        result.Parts.ShouldBe(partCount);
    }

    [Test]
    public async Task Summarise_WhenPartFails_ShouldThrowLlmFailureNamingThePart()
    {
        var transcript = EngineFixtures.Transcript(120);
        var client = new ScriptedLlmClient((_, n) => n == 2
            ? throw new LlmFailureException(new LlmFailure(LlmFailureKind.TimedOut, "example.com did not answer."))
            : Done);

        var thrown = await Should.ThrowAsync<LlmFailureException>(() => new SummaryEngine(client).SummariseAsync(
            EngineFixtures.Meeting, transcript, EngineFixtures.Route(8192), EngineFixtures.Run(), [], new EngineFixtures.Recorder(), CancellationToken.None));

        thrown.Failure.Kind.ShouldBe(LlmFailureKind.TimedOut);
        thrown.Message.ShouldStartWith("Part 2 of ");
    }

    [Test]
    public async Task Summarise_WhenPartNotesCarryTimes_ShouldKeepThemThroughCombine()
    {
        var transcript = EngineFixtures.Transcript(120);
        var parts = TranscriptSplitter.Split(transcript.Segments, TokenEstimate.PartBudgetTokens(8192));
        var client = new ScriptedLlmClient((messages, n) => n <= parts.Count
            ? $"## Key points\n- Part {n} point [{n:00}:05]\n"
            : "## Overview\nA long talk.\n## Key points\n" + string.Join("", Enumerable.Range(1, parts.Count).Select(i => $"- Part {i} point [{i:00}:05]\n")));

        var result = await new SummaryEngine(client).SummariseAsync(
            EngineFixtures.Meeting, transcript, EngineFixtures.Route(8192), EngineFixtures.Run(), [], new EngineFixtures.Recorder(), CancellationToken.None);

        var combine = client.Calls[^1];
        combine[0].Content.ShouldContain("Never drop a time");
        combine[1].Content.ShouldContain("- Part 1 point [01:05]");
        result.Markdown.ShouldContain("- Part 1 point [01:05]");
        result.Markdown.ShouldContain($"- Part {parts.Count} point [{parts.Count:00}:05]");
    }

    [Test]
    public async Task Summarise_WhenCombineReplyHasNoTimes_ShouldGiveBulletsTheirSegmentTime()
    {
        var segments = new[]
        {
            new TranscriptSegment(0, 0, 60_000, new string('x', 6000) + " the harbour flat keys"),
            new TranscriptSegment(1, 60_000, 120_000, new string('y', 6000) + " plumber coming thursday"),
            new TranscriptSegment(2, 120_000, 180_000, new string('z', 6000) + " measure the back room"),
        };
        var transcript = new TranscriptInput("Notes", "en", 180_000, segments);
        var client = new ScriptedLlmClient((messages, _) => "## Key points\n- The plumber is coming on Thursday\n- Measure the back room\n- Something unrelated about budgets\n");

        var result = await new SummaryEngine(client).SummariseAsync(
            EngineFixtures.Meeting, transcript, EngineFixtures.Route(4096), EngineFixtures.Run(), [], new EngineFixtures.Recorder(), CancellationToken.None);

        result.Parts.ShouldBeGreaterThan(1);
        result.Markdown.ShouldContain("- The plumber is coming on Thursday [01:00]");
        result.Markdown.ShouldContain("- Measure the back room [02:00]");
        result.Markdown.ShouldContain("- Something unrelated about budgets\n");
    }

    [Test]
    public async Task Summarise_WhenModelWritesAGarbledTime_ShouldRemoveItAndLetTheFallbackTimeTheBullet()
    {
        var segments = new[]
        {
            new TranscriptSegment(0, 0, 60_000, "the harbour flat keys"),
            new TranscriptSegment(1, 60_000, 120_000, "plumber coming thursday to fix the tap"),
        };
        var transcript = new TranscriptInput("Notes", "en", 120_000, segments);
        var client = new ScriptedLlmClient((_, _) => "## Key points\n[00:30]\n- The plumber is coming on Thursday to fix the tap [051:20]\n");

        var result = await new SummaryEngine(client).SummariseAsync(
            EngineFixtures.Meeting, transcript, EngineFixtures.Route(8192), EngineFixtures.Run(), [], new EngineFixtures.Recorder(), CancellationToken.None);

        result.Markdown.ShouldBe("## Key points\n- The plumber is coming on Thursday to fix the tap [01:00]\n");
    }

    private static readonly Guid BoardId = Guid.NewGuid();

    private static TranscriptInput Offering(TranscriptInput transcript)
        => transcript with { Tags = [new(BoardId, "Board", "Board meetings."), new(Guid.NewGuid(), "Hiring", "Interviews.")] };

    private static Task<EngineResult> RunAsync(ScriptedLlmClient client, TranscriptInput transcript, int context = 8192)
        => new SummaryEngine(client).SummariseAsync(
            EngineFixtures.Meeting, transcript, EngineFixtures.Route(context), EngineFixtures.Run(), [], new EngineFixtures.Recorder(), CancellationToken.None);

    [Test]
    public async Task Summarise_WhenTagsChosen_ShouldGiveTheirIdsAndLeaveNoLineInTheMarkdown()
    {
        var client = new ScriptedLlmClient((_, _) => "Title: Weekly\nTags: board\n" + Done);

        var result = await RunAsync(client, Offering(EngineFixtures.Transcript(5)));

        result.TagIds.ShouldBe([BoardId]);
        result.SuggestedTitle.ShouldBe("Weekly");
        result.Markdown.ShouldNotContain("Tags:");
        result.Markdown.ShouldStartWith("## Overview");
    }

    [Test]
    public async Task Summarise_WhenTagsComeBeforeTheTitleWithBlankLines_ShouldReadBoth()
    {
        var client = new ScriptedLlmClient((_, _) => "\nTags: Board\n\n\nTitle: Weekly\n\n" + Done);

        var result = await RunAsync(client, Offering(EngineFixtures.Transcript(5)));

        result.SuggestedTitle.ShouldBe("Weekly");
        result.TagIds.ShouldBe([BoardId]);
        result.Markdown.TrimStart().ShouldStartWith("## Overview");
    }

    [Test]
    public async Task Summarise_WhenNoTagsLine_ShouldGiveNull()
    {
        var client = new ScriptedLlmClient((_, _) => Done);

        var result = await RunAsync(client, Offering(EngineFixtures.Transcript(5)));

        result.TagIds.ShouldBeNull();
    }

    [Test]
    public async Task Summarise_WhenNoTagsWereOffered_ShouldGiveNullAndLeaveALineAlone()
    {
        var client = new ScriptedLlmClient((_, _) => "Tags: Board\n" + Done);

        var result = await RunAsync(client, EngineFixtures.Transcript(5));

        result.TagIds.ShouldBeNull();
        client.Calls[0][0].Content.ShouldNotContain("Tags");
    }

    [Test]
    public async Task Summarise_WhenTagsListIsEmpty_ShouldGiveNull()
    {
        var transcript = EngineFixtures.Transcript(60);
        var plainClient = new ScriptedLlmClient((_, _) => Done);
        var plain = await RunAsync(plainClient, transcript);
        var client = new ScriptedLlmClient((_, _) => "Tags: Board\n" + Done);

        var result = await RunAsync(client, transcript with { Tags = [] });

        result.TagIds.ShouldBeNull();
        client.Calls[0][0].Content.ShouldNotContain("Tags");
        result.Parts.ShouldBe(plain.Parts);
    }

    [Test]
    public async Task Summarise_WhenNoneFit_ShouldGiveAnEmptyList()
    {
        var client = new ScriptedLlmClient((_, _) => "Tags: none\n" + Done);

        var result = await RunAsync(client, Offering(EngineFixtures.Transcript(5)));

        result.TagIds.ShouldNotBeNull();
        result.TagIds.ShouldBeEmpty();
    }

    [Test]
    public async Task Summarise_InParts_ShouldAskForTagsOnlyInTheFinalCombine()
    {
        var client = new ScriptedLlmClient((_, n) => n <= 2 ? "notes [00:10]" : "Tags: Board\n" + Done);

        var result = await RunAsync(client, Offering(EngineFixtures.Transcript(40)));

        client.Calls.Count.ShouldBeGreaterThan(2);
        client.Calls.Take(client.Calls.Count - 1).ShouldAllBe(c => !c[0].Content.Contains("Tags"));
        client.Calls[^1][0].Content.ShouldContain("The second line is \"Tags:");
        result.TagIds.ShouldBe([BoardId]);
    }

    [Test]
    public async Task Summarise_With50LongTagsOnASmallModel_ShouldSplitTheTranscriptMore()
    {
        var plain = EngineFixtures.Transcript(60);
        var tagged = plain with
        {
            Tags = Enumerable.Range(0, 50).Select(i => new TagOption(Guid.NewGuid(), "Tag " + i, new string('d', 200))).ToList(),
        };

        var without = await RunAsync(new ScriptedLlmClient((_, _) => Done), plain);
        var with = await RunAsync(new ScriptedLlmClient((_, _) => Done), tagged);

        with.Parts.ShouldBeGreaterThan(without.Parts);
    }
}
