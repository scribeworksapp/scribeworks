using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Summaries.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Summaries;

/// <summary>
/// The summary of one recording (C1, C2). Served to the web cookie and the phone bearer alike.
/// The recordings list filter (summary=any|has|none|failed) and the list pill use one meaning: has = the recording has a current version;
/// failed = state failed; none = no current version and not queued, running or failed (so none, notSetUp and tooShort rows count as none).
/// </summary>
[Route("api/recordings/{id:guid}/summary")]
public class SummaryController(ISummaryService summaries) : ApiControllerBase
{
    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpGet]
    [ProducesResponseType<SummaryCardView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<SummaryCardView> Get(Guid id) => summaries.GetAsync(id);

    [HttpPost]
    [ProducesResponseType<SummaryCardView>(StatusCodes.Status202Accepted)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<ObjectResult> Summarise(Guid id, SummariseRequest? request)
        => StatusCode(StatusCodes.Status202Accepted, await summaries.SummariseAsync(id, request?.TemplateId, request?.Model));

    [HttpPut]
    [ProducesResponseType<SummaryCardView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<SummaryCardView> Edit(Guid id, EditSummaryRequest request) => summaries.EditAsync(id, request.Markdown);

    [HttpGet("versions")]
    [ProducesResponseType<SummaryVersionsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<SummaryVersionsView> Versions(Guid id) => summaries.VersionsAsync(id);

    [HttpPost("versions/{number:int}/restore")]
    [ProducesResponseType<SummaryCardView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<SummaryCardView> Restore(Guid id, int number) => summaries.RestoreAsync(id, number);

    [HttpPost("title-suggestion/dismiss")]
    [ProducesResponseType<SummaryCardView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<SummaryCardView> DismissTitleSuggestion(Guid id) => summaries.DismissTitleSuggestionAsync(id);

    [HttpGet("download")]
    [Produces("text/markdown", "text/plain")]
    [ProducesResponseType<FileContentResult>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<FileContentResult> Download(Guid id, string format = "md")
    {
        var file = await summaries.DownloadAsync(id, format);
        return File(file.Content, file.ContentType, file.FileName);
    }
}
