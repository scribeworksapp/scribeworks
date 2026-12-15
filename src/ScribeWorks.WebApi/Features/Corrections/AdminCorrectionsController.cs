using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Features.Corrections.Export;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Features.Corrections;

[Route("api/admin/corrections")]
[Authorize(Policy = AdminPolicy.NAME)]
public class AdminCorrectionsController(IAdminCorrections admin, ICorrectionsExport export) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<CorrectionsPageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<CorrectionsPageView> Get([FromQuery] int days = 90) => admin.GetAsync(days);

    [HttpGet("export")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    [Produces("application/zip")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<CorrectionsExportResult> Export([FromQuery] int days = 90) => new(await export.SelectAsync(days));

    [HttpPut("settings")]
    [ProducesResponseType<CorrectionsPageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<CorrectionsPageView> Put(SetCorrectionsEnabledRequest request) => admin.SetEnabledAsync(request.Enabled);
}
