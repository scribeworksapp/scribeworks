using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Corrections;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Features.Corrections.Export;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Tests.Corrections.Export;

// A stand-in for the selection: returns the one a test sets, with the real switch check (409 while the server switch is off, no
// summary while off). It reads the switch through the request's DbContext, so register it per request with ConfigureTestServices:
// RemoveAll, then AddScoped(sp => new FakeCorrectionsExport(sp.GetRequiredService<AppDbContext>(), selection)).
public sealed class FakeCorrectionsExport(AppDbContext db, ExportSelection selection) : ICorrectionsExport
{
    public async Task<ExportSelection> SelectAsync(int days)
    {
        if (!await IsOnAsync())
        {
            throw new ConflictException(ImproveTranscription.IMPROVE_TRANSCRIPTION_OFF);
        }

        return selection;
    }

    public async Task<CorrectionsExportView?> SummaryAsync(int days) => await IsOnAsync() ? ExportLabels.ViewOf(selection) : null;

    private async Task<bool> IsOnAsync()
        => (await db.ServerSettings.AsNoTracking().SingleAsync(s => s.Id == ServerSettings.ROW_ID)).ImproveTranscriptionEnabled;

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
