using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Corrections;

[Route("api/recordings/{id:guid}")]
public class CorrectionsController(ICorrectionService corrections) : ApiControllerBase
{
    [HttpPost("segments/{index:int}/correction")]
    [ProducesResponseType<CorrectionResultView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<LineChangedResponse>(StatusCodes.Status409Conflict)]
    public Task<CorrectionResultView> Correct(Guid id, int index, CorrectLineRequest request) => corrections.CorrectAsync(id, index, request);

    [HttpPost("corrections/{correctionId:guid}/undo")]
    [ProducesResponseType<CorrectionResultView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<LineChangedResponse>(StatusCodes.Status409Conflict)]
    public Task<CorrectionResultView> Undo(Guid id, Guid correctionId) => corrections.UndoAsync(id, correctionId);
}
