using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// Splits the transcript into parts, asks the model once per part, then merges the notes, in rounds when they don't fit one
// request. One part is the summary itself and skips the merge. Never reads the database and never sees audio.
[RegisterSingleton(For = typeof(ISummaryEngine))]
public sealed class SummaryEngine(IRoutedCompletion completion) : ISummaryEngine
{
    public async Task<EngineResult> SummariseAsync(
        TemplateSpec template,
        TranscriptInput transcript,
        TaskRoute route,
        LlmRun run,
        IReadOnlyList<PartNote> savedNotes,
        IProgress<PartProgress> progress,
        CancellationToken cancellationToken)
    {
        // The tag list rides in the final request, so the transcript gets that much less of the window (D4).
        var tagTokens = TokenEstimate.TokensOf(PromptBuilder.TagsBlock(transcript.Tags).Length);
        var budget = TokenEstimate.PartBudgetTokens(Math.Max(1, route.SmallestContextTokens - tagTokens));
        var made = new Made(route.Primary);
        var parts = TranscriptSplitter.Split(transcript.Segments, budget);
        var total = parts.Count;
        var notes = new List<string>();
        progress.Report(new PartProgress(PartPhase.Summarising, 0, total, null));
        foreach (var part in parts)
        {
            var saved = savedNotes.FirstOrDefault(n =>
                n.Index == part.Index && n.FirstSegmentIndex == part.FirstSegmentIndex && n.LastSegmentIndex == part.LastSegmentIndex);
            if (saved != null)
            {
                notes.Add(saved.Notes);
                progress.Report(new PartProgress(PartPhase.Summarising, part.Index + 1, total, null));
                continue;
            }

            var messages = total == 1
                ? PromptBuilder.Summary(template, transcript, part)
                : PromptBuilder.PartNotes(template, transcript, part, total);
            var text = await CompleteAsync(route, run, made, messages, total > 1 ? $"Part {part.Index + 1} of {total}" : null, cancellationToken);
            notes.Add(text);
            progress.Report(new PartProgress(
                PartPhase.Summarising,
                part.Index + 1,
                total,
                new PartNote(part.Index, part.FirstSegmentIndex, part.LastSegmentIndex, text)));
        }

        var markdown = total == 1 ? notes[0] : await CombineAsync(template, transcript, route, run, made, notes, budget, progress, cancellationToken);
        // Garbled times and time-only lines out, then times, so a time the model made up past the end is still dropped by the
        // normaliser and a bullet whose garbled time was removed is timed by the fallback.
        IReadOnlyList<Guid>? tagIds = null;
        if (transcript.Tags is { Count: > 0 })
        {
            (markdown, tagIds) = SuggestedTagsParser.Extract(markdown, transcript.Tags);
        }

        var (body, suggestedTitle) = SuggestedTitleParser.Extract(markdown);
        var timed = TimeMatcher.FillMissing(SummaryMarkdownNormaliser.Tidy(body), transcript.Segments);
        return new EngineResult(SummaryMarkdownNormaliser.Normalise(timed, template.Sections, transcript.DurationMs), total, made.Model, made.ByFallback, suggestedTitle, tagIds);
    }

    private async Task<string> CombineAsync(
        TemplateSpec template,
        TranscriptInput transcript,
        TaskRoute route,
        LlmRun run,
        Made made,
        List<string> notes,
        int budget,
        IProgress<PartProgress> progress,
        CancellationToken cancellationToken)
    {
        var current = notes;
        while (current.Sum(n => TokenEstimate.TokensOf(n.Length)) > budget && current.Count > 1)
        {
            var groups = Group(current, budget);
            if (groups.Count == current.Count)
            {
                break;
            }

            var next = new List<string>();
            for (var i = 0; i < groups.Count; i++)
            {
                progress.Report(new PartProgress(PartPhase.Combining, i, groups.Count, null));
                next.Add(groups[i].Count == 1
                    ? groups[i][0]
                    : await CompleteAsync(route, run, made, PromptBuilder.Combine(template, transcript, groups[i], false), "Combining the notes", cancellationToken));
            }

            current = next;
        }

        progress.Report(new PartProgress(PartPhase.Combining, 0, 1, null));
        var result = await CompleteAsync(route, run, made, PromptBuilder.Combine(template, transcript, current, true), "Combining the notes", cancellationToken);
        progress.Report(new PartProgress(PartPhase.Combining, 1, 1, null));
        return result;
    }

    // Consecutive notes, each group within the budget (a note alone can be over it).
    private static List<List<string>> Group(List<string> notes, int budget)
    {
        var groups = new List<List<string>>();
        var used = 0;
        foreach (var note in notes)
        {
            var tokens = TokenEstimate.TokensOf(note.Length);
            if (groups.Count == 0 || used + tokens > budget)
            {
                groups.Add([]);
                used = 0;
            }

            groups[^1].Add(note);
            used += tokens;
        }

        return groups;
    }

    private async Task<string> CompleteAsync(TaskRoute route, LlmRun run, Made made, IReadOnlyList<LlmMessage> messages, string? what, CancellationToken cancellationToken)
    {
        try
        {
            var reply = await completion.CompleteAsync(route, run, messages, cancellationToken);
            made.Model = reply.MadeBy;
            made.ByFallback |= reply.ByFallback;
            return reply.Text;
        }
        catch (LlmFailureException failure) when (what != null)
        {
            throw new LlmFailureException(failure.Failure with { Message = $"{what} failed: {failure.Failure.Message}" }, failure);
        }
    }

    // The model that answered last, and whether any answer came from the fallback.
    private sealed class Made(RoutedModel model)
    {
        public RoutedModel Model { get; set; } = model;

        public bool ByFallback { get; set; }
    }
}
