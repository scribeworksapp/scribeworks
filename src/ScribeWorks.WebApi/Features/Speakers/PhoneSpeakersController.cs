using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Speakers;

[Route("api/recordings/{id:guid}/speakers/phone")]
public class PhoneSpeakersController(IPhoneSpeakers phoneSpeakers) : ApiControllerBase
{
    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpPut]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<NoContentResult> Replace(Guid id, PhoneSpeakersRequest request) => NoContentAfter(phoneSpeakers.ReplaceAsync(id, request));
}
