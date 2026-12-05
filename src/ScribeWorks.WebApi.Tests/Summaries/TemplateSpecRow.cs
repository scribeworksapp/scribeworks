using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Engine;

namespace ScribeWorks.WebApi.Tests.Summaries;

// A template row to seed (built-in, server or personal), with its version and Changed flag. Sections default to Overview and
// Key points. A built-in key makes it a built-in.
public sealed record TemplateSpecRow(string Name)
{
    public SummaryTemplateScope Scope { get; init; } = SummaryTemplateScope.Server;

    public Guid? OwnerUserId { get; init; }

    public string? BuiltInKey { get; init; }

    public int BuiltInContentVersion { get; init; } = 1;

    public int Version { get; init; } = 1;

    public bool Changed { get; init; }

    public bool InDetect { get; init; } = true;

    public string WhenToUse { get; init; } = "Whenever it fits.";

    public string Instructions { get; init; } = "Summarise it.";

    public IReadOnlyList<TemplateSection> Sections { get; init; } =
        [new("Overview", "Two or three sentences."), new("Key points", "One bullet each.")];
}
