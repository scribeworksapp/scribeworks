using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Features.Accounts.SignIn;

// Settings › Sign-in (C8): how people sign in and the diagnostic for the proxy's headers. Admins only.
[Route("api/admin/sign-in")]
[Authorize(Policy = AdminPolicy.NAME)]
public class SignInController(ISignInSettingsService service) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<SignInSettingsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<SignInSettingsView> Get(CancellationToken ct) => service.GetAsync(ct);

    [HttpGet("check")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    [ProducesResponseType<SignInCheckView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<SignInCheckView> Check(CancellationToken ct) => service.CheckAsync(Request, ct);
}
