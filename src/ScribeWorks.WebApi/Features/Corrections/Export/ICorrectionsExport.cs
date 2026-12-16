using ScribeWorks.WebApi.Features.Corrections.Contracts;

namespace ScribeWorks.WebApi.Features.Corrections.Export;

// Which corrected lines go in the export (C5), and the one-line summary the Corrections page shows.
public interface ICorrectionsExport
{
    // Throws a 409 improve_transcription_off while the server switch is off.
    Task<ExportSelection> SelectAsync(int days);

    // Null while the server switch is off, else worked out from SelectAsync.
    Task<CorrectionsExportView?> SummaryAsync(int days);
}
