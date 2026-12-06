using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Recordings;

[Route("api/recordings")]
public class TranscriptController(ITranscriptExport export) : ApiControllerBase
{
    [HttpGet("{id:guid}/transcript")]
    [Produces("text/plain", "text/markdown", "application/x-subrip", "text/vtt")]
    [ProducesResponseType<FileContentResult>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<FileContentResult> Get(Guid id, string? format, string? version)
    {
        var file = await export.ExportAsync(id, format, version);
        return File(file.Content, file.ContentType, file.FileName);
    }
}
