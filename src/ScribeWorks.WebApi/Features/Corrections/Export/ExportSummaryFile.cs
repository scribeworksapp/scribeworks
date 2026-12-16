using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Corrections.Export;

// export.json (C5, golden export-summary.json). Counts describe what was written.
public record ExportSummaryFile(
    [property: JsonPropertyName("format")] string Format,
    [property: JsonPropertyName("version")] int Version,
    [property: JsonPropertyName("days")] int Days,
    [property: JsonPropertyName("lines")] int Lines,
    [property: JsonPropertyName("audio_seconds")] double AudioSeconds,
    [property: JsonPropertyName("recordings")] int Recordings,
    [property: JsonPropertyName("people")] int People,
    [property: JsonPropertyName("left_out")] IReadOnlyList<ExportLeftOut> LeftOut)
{
    public const string FORMAT = "scribeworks-corrections";
    public const int VERSION = 1;
}
