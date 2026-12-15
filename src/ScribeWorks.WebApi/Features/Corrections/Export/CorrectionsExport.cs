using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Corrections.Export;

[RegisterPerRequest(For = typeof(ICorrectionsExport))]
public class CorrectionsExport(AppDbContext db) : ICorrectionsExport
{
    private const int MAX_DAYS = 3650;

    public async Task<ExportSelection> SelectAsync(int days)
    {
        var settings = await db.ServerSettings.AsNoTracking().SingleAsync(s => s.Id == ServerSettings.ROW_ID);
        if (!settings.ImproveTranscriptionEnabled)
        {
            throw new ConflictException(ImproveTranscription.IMPROVE_TRANSCRIPTION_OFF);
        }

#pragma warning disable S1135 // replaced by the "Which lines go in" task
        // TODO: choose the corrected lines; until then nothing is selected.
#pragma warning restore S1135
        return new ExportSelection(Math.Clamp(days, 1, MAX_DAYS), [], []);
    }

    public async Task<CorrectionsExportView?> SummaryAsync(int days)
    {
        var settings = await db.ServerSettings.AsNoTracking().SingleAsync(s => s.Id == ServerSettings.ROW_ID);
        if (!settings.ImproveTranscriptionEnabled)
        {
            return null;
        }

        return ExportLabels.ViewOf(await SelectAsync(days));
    }
}
