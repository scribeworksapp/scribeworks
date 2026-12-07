using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Features.Accounts.Invites;

// Invites an admin makes (C2): one link per email, re-issued or cancelled by id. Admins only.
[Route("api/admin/invites")]
[Authorize(Policy = AdminPolicy.NAME)]
public class InvitesController(IInviteService invites) : ApiControllerBase
{
    [HttpPost]
    [ProducesResponseType<InvitesCreatedView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<InvitesCreatedView> Create(InvitesRequest request) => invites.CreateAsync(request.Emails, request.Role, Origin);

    [HttpPost("{id:guid}/link")]
    [ProducesResponseType<InviteLink>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<InviteLink> Reissue(Guid id) => invites.ReissueAsync(id, Origin);

    [HttpDelete("{id:guid}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<NoContentResult> Cancel(Guid id) => NoContentAfter(invites.CancelAsync(id));

    [HttpPut("{id:guid}/role")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<NoContentResult> SetRole(Guid id, InviteRoleRequest request) => NoContentAfter(invites.SetRoleAsync(id, request.Role));

    private string Origin => $"{Request.Scheme}://{Request.Host}";
}
