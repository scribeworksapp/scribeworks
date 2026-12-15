using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Features.Corrections.Export;

namespace ScribeWorks.WebApi.Tests.Corrections.Export;

// A stand-in for the selection: returns the one a test sets, and its summary the way the real one works it out. Register it with
// ConfigureTestServices (RemoveAll, then AddSingleton).
public sealed class FakeCorrectionsExport(ExportSelection selection) : ICorrectionsExport
{
    public Task<ExportSelection> SelectAsync(int days) => Task.FromResult(selection);

    public Task<CorrectionsExportView?> SummaryAsync(int days) => Task.FromResult<CorrectionsExportView?>(ExportLabels.ViewOf(selection));

    // Two lines of one recording whose audio is not in the store, 4.32 s and 2 s long.
    public static ExportSelection TwoLines() => new(
        90,
        [
            new ExportRecording("r0001", "p01", "no-such-blob", [Line(0, 0, 4320), Line(1, 5000, 7000)]),
        ],
        [new ExportLeftOut("split_cut", 2)]);

    private static ExportLine Line(int index, long startMs, long endMs) => new(
        $"r0001-l{index:0000}",
        index,
        startMs,
        endMs,
        "we use kubectl daily",
        "we use cube control daily",
        null,
        "en",
        [new ExportChange("misheard", "cube control", "kubectl", null, null)],
        new ExportRun("parakeet-tdt-0.6b-v3-int8", "2026.11", "upload", null, null, null, false),
        null,
        null);
}
