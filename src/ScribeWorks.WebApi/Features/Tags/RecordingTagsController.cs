using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Tags;

// Putting a tag on a recording and taking it off, by hand. The recording must be the caller's own. Not in the phone's API group.
[Route("api/recordings/{id:guid}/tags/{tagId:guid}")]
public class RecordingTagsController(IRecordingTagChanges changes) : ApiControllerBase
{
    [HttpPut]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<NoContentResult> Put(Guid id, Guid tagId) => NoContentAfter(changes.PutOnAsync(id, tagId));

    [HttpDelete]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<NoContentResult> Delete(Guid id, Guid tagId) => NoContentAfter(changes.TakeOffAsync(id, tagId));
}
