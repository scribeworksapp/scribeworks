using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Features.Corrections;

[Route("api/admin/corrections")]
[Authorize(Policy = AdminPolicy.NAME)]
public class AdminCorrectionsController(IAdminCorrections admin) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<CorrectionsPageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<CorrectionsPageView> Get([FromQuery] int days = 90) => admin.GetAsync(days);

    [HttpPut("settings")]
    [ProducesResponseType<CorrectionsPageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<CorrectionsPageView> Put(SetCorrectionsEnabledRequest request) => admin.SetEnabledAsync(request.Enabled);
}
