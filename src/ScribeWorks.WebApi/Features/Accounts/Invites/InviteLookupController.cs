using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Accounts.Invites;

// The invite page's one request (C2). Anonymous: the person opening an invite link is not signed in yet.
[Route("api/invites")]
public class InviteLookupController(IInviteService invites) : ApiControllerBase
{
    [AllowAnonymous]
    [HttpGet("{token}")]
    [ProducesResponseType<InviteView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status410Gone)]
    public Task<InviteView> Lookup(string token) => invites.LookupAsync(token);
}
