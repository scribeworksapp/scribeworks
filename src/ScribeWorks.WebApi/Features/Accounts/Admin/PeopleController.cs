using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Features.Accounts.Admin;

// People admin (C5): the list of people and approving or rejecting them. Admins only.
[Route("api/admin/people")]
[Authorize(Policy = AdminPolicy.NAME)]
public class PeopleController(IPeopleAdmin people) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<PeopleView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<PeopleView> List() => people.ListAsync();

    [HttpPost("{id:guid}/approve")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<NoContentResult> Approve(Guid id) => NoContentAfter(people.ApproveAsync(id));

    [HttpPost("{id:guid}/reject")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<NoContentResult> Reject(Guid id) => NoContentAfter(people.RejectAsync(id));
}
