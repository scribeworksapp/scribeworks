using System.Text;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Vocabulary.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Vocabulary;

[Route("api/vocabulary")]
public class VocabularyImportController(IVocabularyImport import, VocabularyGuards guards) : ApiControllerBase
{
    [HttpPost("import/preview")]
    [ProducesResponseType<ImportPreviewView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public async Task<ImportPreviewView> Preview(ImportRequest request)
    {
        await guards.CheckImportAsync(request);
        return await import.PreviewAsync(request);
    }

    [HttpPost("import")]
    [ProducesResponseType<ImportResultView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public async Task<ImportResultView> Import(ImportRequest request)
    {
        await guards.CheckImportAsync(request);
        return await import.ImportAsync(request);
    }

    [HttpGet("export")]
    [Produces("text/csv")]
    [ProducesResponseType<string>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    public async Task<FileContentResult> Export(string? list)
    {
        var checkedList = VocabularyGuards.CheckList(list ?? "mine");
        return File(Encoding.UTF8.GetBytes(await import.ExportAsync(checkedList)), "text/csv; charset=utf-8", $"vocabulary-{checkedList}.csv");
    }
}
