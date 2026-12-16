using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Corrections.Export;

// One entry of a manifest line's changes (C5, golden export-manifest-line.json).
public record ExportManifestChange(
    [property: JsonPropertyName("kind")] string Kind,
    [property: JsonPropertyName("before")] string Before,
    [property: JsonPropertyName("after")] string After,
    [property: JsonPropertyName("clean_before")] string? CleanBefore,
    [property: JsonPropertyName("clean_after")] string? CleanAfter);
