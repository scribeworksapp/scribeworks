using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Accounts;

[Route("api/me")]
public class MeController(IUserAccounts accounts) : ApiControllerBase
{
    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpGet]
    [AllowAnonymous]
    [ProducesResponseType<MeView>(StatusCodes.Status200OK)]
    public async Task<MeView> Get() => MeView.From(await accounts.FindCurrentAsync());
}
