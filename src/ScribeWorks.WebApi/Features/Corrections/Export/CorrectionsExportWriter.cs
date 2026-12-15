using System.IO.Compression;
using System.Text.Encodings.Web;
using System.Text.Json;
using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Corrections.Export;

[RegisterPerRequest(For = typeof(ICorrectionsExportWriter))]
public class CorrectionsExportWriter : ICorrectionsExportWriter
{
    public const string MANIFEST_ENTRY = "manifest.jsonl";
    public const string SUMMARY_ENTRY = "export.json";

    private const int MS_PER_SECOND = 1000;

    // The file records carry their own snake_case names. Not the API's options: nulls are written and Thai stays readable (C5).
    public static readonly JsonSerializerOptions JsonOptions = new()
    {
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.Never,
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower,
        WriteIndented = false,
    };

    private static readonly JsonSerializerOptions IndentedOptions = new(JsonOptions) { WriteIndented = true };

    public async Task WriteAsync(ExportSelection selection, Stream stream, CancellationToken cancellationToken)
    {
        var archive = await ZipArchive.CreateAsync(stream, ZipArchiveMode.Create, leaveOpen: true, entryNameEncoding: null, cancellationToken);
        await using (archive.ConfigureAwait(false))
        {
#pragma warning disable S1135 // replaced by the "Audio clips and the zip" task
            // TODO: write each line's clip and its manifest line; until then manifest.jsonl is empty.
#pragma warning restore S1135
            await AddAsync(archive, stream, MANIFEST_ENTRY, [], cancellationToken);
            await AddAsync(archive, stream, SUMMARY_ENTRY, JsonSerializer.SerializeToUtf8Bytes(SummaryOf(selection), IndentedOptions), cancellationToken);
        }

        // The archive's disposal writes the central directory, which the output stream may be holding.
        await stream.FlushAsync(cancellationToken);
    }

    private static async Task AddAsync(ZipArchive archive, Stream stream, string name, byte[] content, CancellationToken cancellationToken)
    {
        var entry = archive.CreateEntry(name, CompressionLevel.NoCompression);
        var entryStream = await entry.OpenAsync(cancellationToken);
        await entryStream.WriteAsync(content, cancellationToken);
        await entryStream.DisposeAsync();
        await stream.FlushAsync(cancellationToken);
    }

    private static ExportSummaryFile SummaryOf(ExportSelection selection)
    {
        var lines = selection.Recordings.SelectMany(r => r.Lines).ToList();
        var audioMs = lines.Sum(l => l.EndMs - l.StartMs);
        return new ExportSummaryFile(
            ExportSummaryFile.FORMAT,
            ExportSummaryFile.VERSION,
            selection.Days,
            lines.Count,
            Math.Round((double)audioMs / MS_PER_SECOND, 1, MidpointRounding.AwayFromZero),
            selection.Recordings.Count,
            selection.Recordings.Select(r => r.Person).Distinct().Count(),
            selection.LeftOut.Where(l => l.Lines > 0).ToList());
    }
}
