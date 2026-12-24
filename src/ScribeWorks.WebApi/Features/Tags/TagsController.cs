using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Tags.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Tags;

// The web's tag list. Not in the phone's API group.
[Route("api/tags")]
public class TagsController(ITagsService tags, TagGuards guards) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<TagsPageView>(StatusCodes.Status200OK)]
    public Task<TagsPageView> Get() => tags.GetPageAsync();

    [HttpPost]
    [ProducesResponseType<TagRowView>(StatusCodes.Status201Created)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<ObjectResult> Post(TagRequest request)
    {
        var checkedTag = await guards.CheckAsync(request, null);
        await guards.CheckRoomAsync();
        return StatusCode(StatusCodes.Status201Created, await tags.AddAsync(checkedTag));
    }

    [HttpPut("{id:guid}")]
    [ProducesResponseType<TagRowView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<TagRowView> Put(Guid id, TagRequest request)
    {
        await guards.OwnAsync(id);
        return await tags.UpdateAsync(id, await guards.CheckAsync(request, id));
    }

    [HttpDelete("{id:guid}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<NoContentResult> Delete(Guid id) => NoContentAfter(tags.DeleteAsync(id));
}
