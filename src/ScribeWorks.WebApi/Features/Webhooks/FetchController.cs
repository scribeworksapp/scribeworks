using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Webhooks;

// Where a receiver fetches a transcript or audio from (contract H6). The token is the only credential, so it is anonymous.
[Route("api/hooks/fetch")]
[AllowAnonymous]
public class FetchController(IFetchReader reader) : ApiControllerBase
{
    [HttpGet("{token}")]
    [Produces("application/json", "audio/mp4", "audio/ogg", "audio/mpeg", "audio/wav")]
    [ProducesResponseType<FetchedTranscript>(StatusCodes.Status200OK)]
    [ProducesResponseType<FileResult>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<IActionResult> Get(string token, CancellationToken cancellationToken)
        => reader.OpenAsync(token, cancellationToken);
}
