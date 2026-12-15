using System.Globalization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Corrections.Export;

// The export zip, streamed to the response (D53). The services come from the request in ExecuteResultAsync, so the action stays one line.
public sealed partial class CorrectionsExportResult(ExportSelection selection) : IActionResult
{
    public const string CONTENT_TYPE = "application/zip";

    public async Task ExecuteResultAsync(ActionContext context)
    {
        var http = context.HttpContext;
        var services = http.RequestServices;
        var writer = services.GetRequiredService<ICorrectionsExportWriter>();
        var logger = services.GetRequiredService<ILogger<CorrectionsExportResult>>();
        var user = services.GetRequiredService<ICurrentUser>();
        var date = services.GetRequiredService<TimeProvider>().GetUtcNow().UtcDateTime;

        http.Response.StatusCode = StatusCodes.Status200OK;
        http.Response.ContentType = CONTENT_TYPE;
        http.Response.Headers.ContentDisposition = string.Create(CultureInfo.InvariantCulture, $"attachment; filename=\"scribeworks-corrections-{date:yyyy-MM-dd}.zip\"");
        LogExport(logger, user.Id, selection.Days, selection.Recordings.Sum(r => r.Lines.Count));

        await using var output = new ExportOutputStream(http.Response.Body);
        await writer.WriteAsync(selection, output, http.RequestAborted);
        await output.FlushAsync(http.RequestAborted);
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Corrections export by admin {AdminId}: last {Days} days, {Lines} lines")]
    private static partial void LogExport(ILogger logger, Guid? adminId, int days, int lines);
}
