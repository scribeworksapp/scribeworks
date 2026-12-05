using System.Diagnostics;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Summaries.Contracts;
using ScribeWorks.WebApi.Features.Summaries.Pipeline;

namespace ScribeWorks.WebApi.Tests.Summaries.RealModel;

// The one place a test talks to a real model, and only when SCRIBEWORKS_TEST_REAL_LLM_URL is set (with _MODEL, and optionally
// _KEY and _CONTEXT). Without it every test is ignored, so CI never makes a call. It is the whole pipeline on a real host:
// upload, queue, worker, runner, card. SCRIBEWORKS_TEST_REAL_OUT, when set, names a folder that gets each summary as Markdown.
public abstract partial class RealModelFixture : ApiTestFixture
{
    private const string URL_VARIABLE = "SCRIBEWORKS_TEST_REAL_LLM_URL";

    private int _next;

    protected override Dictionary<string, string?> ExtraConfig => new()
    {
        ["SCRIBEWORKS_LLM_BASE_URL"] = Environment.GetEnvironmentVariable(URL_VARIABLE),
        ["SCRIBEWORKS_LLM_API_KEY"] = Environment.GetEnvironmentVariable("SCRIBEWORKS_TEST_REAL_LLM_KEY"),
        ["SCRIBEWORKS_LLM_MODEL"] = Environment.GetEnvironmentVariable("SCRIBEWORKS_TEST_REAL_LLM_MODEL"),
        ["SCRIBEWORKS_LLM_CONTEXT_TOKENS"] = Environment.GetEnvironmentVariable("SCRIBEWORKS_TEST_REAL_LLM_CONTEXT"),
    };

    [SetUp]
    public void RequireRealModel()
    {
        if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable(URL_VARIABLE)))
        {
            Assert.Ignore($"Set {URL_VARIABLE} (and SCRIBEWORKS_TEST_REAL_LLM_MODEL) to run the real-model tests.");
        }
    }

    protected sealed record Outcome(SummaryCardView Card, int Parts, double Seconds, long DurationMs);

    // Uploads the transcript, waits for the worker and returns the finished card.
    // asked = a person presses Summarise after the upload. A Thai transcript needs it: the queue skips an upload of fewer than 80
    // "words" counted between spaces, and Thai has no spaces (a bug; see the SCR-182 report).
    protected async Task<Outcome> SummariseAsync(RealTranscript transcript, bool asked = false)
    {
        var request = new CreateRecordingRequest(
            "plaud", "Plaud NotePin", $"real-{Interlocked.Increment(ref _next)}", transcript.Title,
            new DateTimeOffset(2026, 12, 3, 10, 0, 0, TimeSpan.FromHours(7)), (int)transcript.DurationMs, "Pixel 9", transcript.Language,
            "whisper-small", transcript.Segments);
        var watch = Stopwatch.StartNew();
        var response = await Client.PostAsJsonAsync("/api/recordings", request);
        response.EnsureSuccessStatusCode();
        var id = (await response.Content.ReadFromJsonAsync<CreateRecordingResponse>())!.Id;
        if (asked)
        {
            (await Client.PostAsJsonAsync($"/api/recordings/{id}/summary", new SummariseRequest(null))).EnsureSuccessStatusCode();
        }

        await Factory.Services.GetRequiredService<SummaryWork>().WhenIdleAsync();
        watch.Stop();

        var card = (await Client.GetFromJsonAsync<SummaryCardView>($"/api/recordings/{id}/summary"))!;
        var snapshot = await new SummaryProbe(Factory.Services).ReadAsync(id);
        var outcome = new Outcome(card, snapshot?.Current?.Parts ?? 0, watch.Elapsed.TotalSeconds, transcript.DurationMs);
        Report(transcript, outcome);
        return outcome;
    }

    private static void Report(RealTranscript transcript, Outcome outcome)
    {
        var card = outcome.Card;
        var header =
            $"state={card.State} template={card.Template?.Name} label={card.Template?.Label} notSure={card.NotSure != null} " +
            $"parts={outcome.Parts} seconds={outcome.Seconds:F0} details=[{card.Details?.Detected} | {card.Details?.RunnerUp} | {card.Details?.SampleRead} | {card.Details?.Parts} | {card.Details?.Model}] error={card.Error}";
        TestContext.Out.WriteLine(header);
        TestContext.Out.WriteLine(card.Markdown);
        var folder = Environment.GetEnvironmentVariable("SCRIBEWORKS_TEST_REAL_OUT");
        if (!string.IsNullOrWhiteSpace(folder))
        {
            Directory.CreateDirectory(folder);
            var name = Regex.Replace(transcript.Title + "-" + transcript.Language, "[^A-Za-z0-9]+", "-");
            File.WriteAllText(Path.Combine(folder, name + ".md"), $"<!-- {header} -->\n\n{card.Markdown}\n");
        }
    }

    // Every time written in the summary, as seconds.
    protected static IReadOnlyList<long> TimesIn(string markdown)
        => [.. TimePattern().Matches(markdown).Select(m => m.Groups[1].Value.Split(':').Select(long.Parse).Aggregate(0L, (total, part) => total * 60 + part))];

    // The list lines (bullets) of the summary.
    protected static IReadOnlyList<string> Bullets(string markdown)
        => [.. markdown.Split('\n').Select(l => l.Trim()).Where(l => l.StartsWith("- ", StringComparison.Ordinal))];

    [GeneratedRegex(@"\[(\d{1,2}(?::\d{2}){1,2})\]")]
    private static partial Regex TimePattern();
}
