using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Text;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Features.Vocabulary;

namespace ScribeWorks.WebApi.Features.Cleanup.Engine;

// Cleans raw segments with the AI model, part by part. A part is tried 3 times (the call and 2 retries); one that still fails
// is reported as a failed range with its segments raw, and the other parts are kept. The vocabulary pass runs on every
// segment, kept-raw ones too (D12), and the meaning guard throws away a rewrite that lost too much (D13). Never reads the
// database; never logs text.
[RegisterSingleton(For = typeof(ICleanupEngine))]
public sealed class CleanupEngine(IRoutedCompletion completion) : ICleanupEngine
{
    public const int ATTEMPTS = 3;

    public async Task<CleanupOutput> CleanAsync(CleanupInput input, IProgress<CleanupProgress> progress, CancellationToken cancellationToken)
    {
        var promptTokens = Summaries.Engine.TokenEstimate.TokensOf(CleanupPrompt.System(input.Mode, input.Vocabulary).Length);
        var parts = CleanupParts.Split(input.Segments, CleanupParts.BudgetTokens(input.Route.SmallestContextTokens, promptTokens));
        var results = new List<CleanSegmentResult>();
        var failed = new List<FailedPart>();
        LlmFailureKind? failureKind = null;
        Guid? failedProviderId = null;
        var madeBy = input.Route.Primary;
        var byFallback = false;
        int removed = 0, rewrites = 0, fixes = 0, keptRaw = 0;
        progress.Report(new CleanupProgress(0, parts.Count));
        foreach (var part in parts)
        {
            var tried = await TryPartAsync(input, part, cancellationToken);
            var replies = tried.Replies;
            if (tried.MadeBy != null)
            {
                madeBy = tried.MadeBy;
                byFallback |= tried.ByFallback;
            }
            if (replies == null)
            {
                failed.Add(new FailedPart(part.PartIndex, part.FromIndex, part.ToIndex));
                failureKind = tried.Kind;
                failedProviderId = tried.FailedProviderId;
            }
            foreach (var raw in part.Segments)
            {
                var result = Finish(raw, replies?.GetValueOrDefault(raw.Index), input);
                results.Add(result.Segment);
                removed += result.Removed;
                rewrites += result.Rewrites;
                fixes += result.Segment.Fixes.Count;
                // A failed part's segments show raw too, but KeptRawCount is the meaning guard's count (S14), so only parts that got a reply add to it.
                keptRaw += replies != null && result.Segment.KeptRaw ? 1 : 0;
            }
            progress.Report(new CleanupProgress(part.PartIndex + 1, parts.Count));
        }
        return new CleanupOutput(results, failed, removed, rewrites, fixes, keptRaw, madeBy, byFallback, failureKind, failedProviderId);
    }

    private sealed record PartTry(
        IReadOnlyDictionary<int, CleanupReplyParser.Line>? Replies,
        LlmFailureKind? Kind,
        Guid? FailedProviderId,
        RoutedModel? MadeBy,
        bool ByFallback);

    private async Task<PartTry> TryPartAsync(
        CleanupInput input, CleanupPart part, CancellationToken cancellationToken)
    {
        var messages = CleanupPrompt.Messages(input.Mode, input.Vocabulary, part.Segments);
        var valid = part.Segments.Select(s => s.Index).ToHashSet();
        LlmFailureKind? kind = null;
        Guid? providerId = null;
        RoutedModel? madeBy = null;
        var byFallback = false;
        for (var attempt = 0; attempt < ATTEMPTS; attempt++)
        {
            try
            {
                var reply = await completion.CompleteAsync(input.Route, input.Run, messages, cancellationToken);
                madeBy = reply.MadeBy;
                byFallback = reply.ByFallback;
                var lines = CleanupReplyParser.Parse(reply.Text, valid);
                if (lines.Count > 0)
                {
                    return new PartTry(lines, null, null, madeBy, byFallback);
                }
                kind = LlmFailureKind.BadResponse;
                providerId = null; // an empty reply, or one with no usable line
            }
            catch (LlmFailureException e)
            {
                kind = e.Failure.Kind;
                providerId = e.Failure.ProviderId;
            }
        }
        return new PartTry(null, kind, providerId, madeBy, byFallback);
    }

    private sealed record Finished(CleanSegmentResult Segment, int Removed, int Rewrites);

    private static Finished Finish(RawSegment raw, CleanupReplyParser.Line? line, CleanupInput input)
    {
        var rawPass = VocabularyPass.Apply(raw.Text, input.Vocabulary);
        if (line == null)
        {
            return KeptRaw(raw, rawPass);
        }
        var cleanPass = VocabularyPass.Apply(line.Text, input.Vocabulary);
        if (!MeaningGuard.Keep(rawPass.Text, cleanPass.Text, input.Mode) || !MeaningGuard.KeepsTerms(rawPass.Text, cleanPass.Text, input.Vocabulary))
        {
            return KeptRaw(raw, rawPass);
        }
        var counts = WordDiff.Count(WordDiff.Diff(raw.Text, cleanPass.Text, CleanupFixSpans.From(cleanPass.Fixes)));
        return new Finished(new CleanSegmentResult(raw.Index, cleanPass.Text, line.ParagraphStart, false, cleanPass.Fixes), counts.RemovedWords, counts.Rewrites);
    }

    private static Finished KeptRaw(RawSegment raw, (string Text, IReadOnlyList<CleanSegmentFix> Fixes) pass)
        => new(new CleanSegmentResult(raw.Index, pass.Text, false, true, pass.Fixes), 0, 0);
}
