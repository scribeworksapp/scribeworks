using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Findings.Views;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Features.Findings;

// Settings › Feature counts: the server-wide switch, and putting the notice away. Admins only.
[Route("api/admin/findings")]
[Authorize(Policy = AdminPolicy.NAME)]
public class AdminFindingsController(IFindingsPage page) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<AdminFindingsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<AdminFindingsView> Get() => page.GetAdminAsync();

    [HttpPut]
    [ProducesResponseType<AdminFindingsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<AdminFindingsView> Set(SetFindingsEnabledRequest request) => page.SetEnabledAsync(request.Enabled);

    [HttpPost("notice/seen")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<NoContentResult> NoticeSeen() => NoContentAfter(page.NoticeSeenAsync());
}
