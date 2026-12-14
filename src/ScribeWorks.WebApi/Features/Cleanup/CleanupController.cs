using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Cleanup.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Cleanup;

/// <summary>
/// The clean-up of one recording (C-CL2 to C-CL4). Served to the web cookie and the phone bearer alike. The same view is on the
/// recording page (C-CL1) and the transcript download takes ?version=clean (C-CL5).
/// </summary>
[Route("api/recordings/{id:guid}/cleanup")]
public class CleanupController(ICleanupService cleanup) : ApiControllerBase
{
    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpGet]
    [ProducesResponseType<CleanupView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<CleanupView> Get(Guid id) => cleanup.GetAsync(id);

    [HttpGet("changes")]
    [ProducesResponseType<ChangesView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<ChangesView> Changes(Guid id) => cleanup.ChangesAsync(id);

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpPost]
    [ProducesResponseType<CleanupView>(StatusCodes.Status202Accepted)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<ObjectResult> CleanUp(Guid id, CleanupRequest? request)
        => StatusCode(StatusCodes.Status202Accepted, await cleanup.RequestAsync(id, request?.Mode, request?.PartIndex));
}
