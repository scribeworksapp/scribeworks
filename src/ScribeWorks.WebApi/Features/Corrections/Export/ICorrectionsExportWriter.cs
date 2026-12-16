namespace ScribeWorks.WebApi.Features.Corrections.Export;

// Writes the export zip for a selection: clips, manifest.jsonl, then export.json. The stream is the response body behind an
// ExportOutputStream, so nothing is stored (D53).
public interface ICorrectionsExportWriter
{
    Task WriteAsync(ExportSelection selection, Stream stream, CancellationToken cancellationToken);
}
