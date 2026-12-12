using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Summaries.RealModel;

namespace ScribeWorks.WebApi.Tests.Cleanup.RealModel;

// Real-model tests for clean-up. Same switch as SCR-3's: nothing runs, and CI makes no call, unless
// SCRIBEWORKS_TEST_REAL_LLM_URL (with _MODEL, and optionally _KEY and _CONTEXT) is set; RealModelFixture ignores every test
// otherwise. The host runs the real ICleanupEngine (WithRealCleanupEngine); SCRIBEWORKS_TEST_REAL_OUT, when set, gets each
// clean text as a file.
public abstract class CleanupRealModelFixture : RealModelFixture
{
    private const int DEFAULT_CONTEXT_TOKENS = 8192;

    protected override bool WithRealCleanupEngine => true;

    protected sealed record Cleaned(CleanupOutput Output, IReadOnlyList<RawSegment> Raw, string CleanText, MeasureResult Measure, double Seconds);

    // A run takes minutes on a small local model, so each transcript and mode runs once per test process and every test that
    // needs it reads the same result.
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<(string Title, CleanupMode Mode), Task<Cleaned>> Runs = new();

    protected Task<Cleaned> CleanAsync(CleanupTestTranscript transcript, CleanupMode mode)
        => Runs.GetOrAdd((transcript.Title, mode), _ => RunAsync(transcript, mode));

    private async Task<Cleaned> RunAsync(CleanupTestTranscript transcript, CleanupMode mode)
    {
        var raw = transcript.Segments.Select((s, i) => new RawSegment(i, s.StartMs, s.EndMs, s.Text)).ToList();
        var endpoint = new LlmEndpoint(
            Environment.GetEnvironmentVariable("SCRIBEWORKS_TEST_REAL_LLM_URL")!,
            Environment.GetEnvironmentVariable("SCRIBEWORKS_TEST_REAL_LLM_KEY"),
            Environment.GetEnvironmentVariable("SCRIBEWORKS_TEST_REAL_LLM_MODEL") ?? "",
            int.TryParse(Environment.GetEnvironmentVariable("SCRIBEWORKS_TEST_REAL_LLM_CONTEXT"), out var context) ? context : DEFAULT_CONTEXT_TOKENS);
        var engine = Factory.Services.GetRequiredService<ICleanupEngine>();

        var watch = System.Diagnostics.Stopwatch.StartNew();
        var output = await engine.CleanAsync(new CleanupInput(raw, mode, transcript.Vocabulary, TestRoutes.To(endpoint, LlmTask.Cleanup), TestRoutes.Run(LlmTask.Cleanup)), new Progress(), CancellationToken.None);
        watch.Stop();

        var cleanText = string.Join('\n', output.Segments.OrderBy(s => s.Index).Select(s => s.Text));
        var measure = VocabularyMeasure.Measure(transcript.TermSpellings, transcript.ExpectedText, cleanText);
        var result = new Cleaned(output, raw, cleanText, measure, watch.Elapsed.TotalSeconds);
        PrintReport(transcript, mode, result);
        return result;
    }

    private static void PrintReport(CleanupTestTranscript transcript, CleanupMode mode, Cleaned cleaned)
    {
        var o = cleaned.Output;
        TestContext.Out.WriteLine(
            $"{transcript.Title} [{mode}] segments={cleaned.Raw.Count} vocabularyRate={cleaned.Measure.Rate:P1} ({cleaned.Measure.Right}/{cleaned.Measure.Expected}) " +
            $"keptRaw={o.KeptRawCount} failedParts={o.FailedParts.Count} failure={o.FailureKind} removedWords={o.RemovedWords} " +
            $"rewrites={o.Rewrites} fixes={o.VocabularyFixes} seconds={cleaned.Seconds:F0}");
        foreach (var term in cleaned.Measure.Terms.Where(t => t.Right < t.Expected))
        {
            TestContext.Out.WriteLine($"  missed {term.Term}: {term.Right}/{term.Expected}");
        }

        var folder = Environment.GetEnvironmentVariable("SCRIBEWORKS_TEST_REAL_OUT");
        if (!string.IsNullOrWhiteSpace(folder))
        {
            Directory.CreateDirectory(folder);
            File.AppendAllText(Path.Combine(folder, "report.txt"),
                $"{transcript.Title} [{mode}] vocabularyRate={cleaned.Measure.Rate:P1} ({cleaned.Measure.Right}/{cleaned.Measure.Expected}) keptRaw={o.KeptRawCount} " +
                $"failedParts={o.FailedParts.Count} failure={o.FailureKind} seconds={cleaned.Seconds:F0} " +
                $"missed=[{string.Join("; ", cleaned.Measure.Terms.Where(t => t.Right < t.Expected).Select(t => $"{t.Term} {t.Right}/{t.Expected}"))}]\n");
            var name = System.Text.RegularExpressions.Regex.Replace($"cleanup-{transcript.Title}-{transcript.Language}-{mode}", "[^A-Za-z0-9]+", "-");
            File.WriteAllText(Path.Combine(folder, name + ".txt"), cleaned.CleanText);
        }
    }

    // Reports synchronously, so nothing is lost when the test ends.
    private sealed class Progress : IProgress<CleanupProgress>
    {
        public void Report(CleanupProgress value) => TestContext.Out.WriteLine($"  part {value.PartsDone}/{value.PartsTotal}");
    }
}
