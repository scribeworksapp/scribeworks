using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Tests.Ai.Kit;

namespace ScribeWorks.WebApi.Tests.Summaries.Engine;

public static class EngineFixtures
{
    public static readonly TemplateSpec Meeting = new(
        Guid.NewGuid(), "Meeting", 1, "A meeting", "Be brief.", true,
        [new("Overview", "Two sentences."), new("Key points", "The main points."), new("Action items", "Who does what.")]);

    public static TaskRoute Route(int contextTokens) => TestRoutes.To(Endpoint(contextTokens));

    public static LlmRun Run() => TestRoutes.Run();

    public static LlmEndpoint Endpoint(int contextTokens) => new("https://example.com/v1", null, "model", contextTokens);

    // One segment a minute, each about 600 characters.
    public static TranscriptInput Transcript(int minutes, string? language = "en")
        => new("Weekly sync", language, minutes * 60_000L,
            Enumerable.Range(0, minutes).Select(i => new TranscriptSegment(i, i * 60_000L, (i + 1) * 60_000L, new string('x', 600) + i)).ToList());

    public sealed class Recorder : IProgress<PartProgress>
    {
        private readonly List<PartProgress> reports = [];

        public IReadOnlyList<PartProgress> Reports => reports;

        public void Report(PartProgress value) => reports.Add(value);
    }
}
